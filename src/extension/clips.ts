import * as vscode from 'vscode';
import { laneKey } from '../shared/arrangement';
import { type MixerChain, readChains } from '../shared/chains';
import { type ClipSource, readClipSource, type TextEdit } from '../shared/clip';
import type { ClipModel, FromClip, RecordView, ToClip } from '../shared/clipView';
import { type ClockSnapshot } from '../shared/controls';
import { drumRowFor, KEY_VELOCITY, mergeNotes, midiToDegree, quantizeTakes, recordDrums, recordedVelocity, recordStart, type Take } from '../shared/midiRecord';
import { LENGTHS, melodyEdits, type PlayedNote, readMelody, readScale, type RollNote } from '../shared/pianoroll';
import type { ClipHap } from '../shared/protocol';
import { drumEdits, drumsOnGrid, readDrums, setSteps } from '../shared/steps';
import { lf, lineColumn } from '../shared/sync';

export interface ClipActions {
	/** What the engine of the song plays of part `label` (`$#0` for the first `$:`), or undefined when no engine has it. */
	query(document: vscode.TextDocument, label: string, from: number, cycles: number): Promise<ClipHap[] | undefined>;
	/** Evaluates the song again where it plays, so an edit is heard at once. */
	evaluate(document: vscode.TextDocument): void;
	isPlaying(document: vscode.TextDocument): boolean;
	/** Starts the song, for a recording armed while it is stopped. */
	play(document: vscode.TextDocument): void;
	/** Opens MIDI inputs for a recording (`all`, or one port's name); the inputs of the machine, or undefined without MIDI. */
	listen(input: string): Promise<string[] | undefined>;
	/** Render to .mid of one part (its engine label). */
	renderMidi(document: vscode.TextDocument, label: string): void;
	/** A place to draw the editor of a part, closing the one that was open: the overlay of the Devices view. */
	surface(title: string): ClipSurface;
}

/** Where a clip editor is drawn and how it talks to its page. */
export interface ClipSurface {
	post(message: ToClip): void;
	/** Brings it to the front. */
	reveal(): void;
	readonly visible: boolean;
	onMessage(listener: (message: FromClip) => void): void;
	/** The editor went: closed by hand, or another part's editor took its place. */
	onClose(listener: () => void): void;
	close(): void;
}

/**
 * Seconds from the scheduler's clock to the speakers: the cyclist plays a hap `latency` (0.1 s) after its cycle comes
 * up, and the audio output adds its own. A player plays along with what is heard, so a note is placed this much
 * earlier. Expected from reading @strudel/core 1.2.6's cyclist, not measured by ear.
 */
const RECORD_LATENCY = 0.12;

/** A recording of a tab: armed, counting in, or recording. Song cycles throughout, as heard. */
interface Recording {
	overdub: boolean;
	input: string;
	snap: number;
	phase: RecordView['phase'];
	countIn?: number;
	start?: number;
	end?: number;
	takes: Take[];
	/** Notes held now, by pitch. */
	held: Map<number, Take>;
	timer: ReturnType<typeof setInterval>;
	/** What the tab was sent last, so a tick sends only a change. */
	last?: string;
}

/** The open editor: a part of a song. */
interface ClipTab {
	surface: ClipSurface;
	document: vscode.TextDocument;
	/** The part's label when the tab opened; found again without its mute and solo marks (`laneKey`). */
	label: string;
	from: number;
	cycles?: number;
	played?: PlayedNote[];
	/** Rows the step sequencer showed, kept while the tab is open: a row whose last hit was clicked off stays. */
	rows: string[];
	/** The step count chosen in the toolbar: the string read back is shown on it while its hits fit. */
	steps?: number;
	state?: Extract<FromClip, { type: 'state' }>;
	refused?: string;
	writes: number;
	clock?: ClockSnapshot;
	recording?: Recording;
	/** Overdub and the input chosen in the toolbar, kept between recordings; the octave of the computer keyboard. */
	overdub: boolean;
	input: string;
	octave: number;
	/** How the last recording ended, for the toolbar. */
	result?: string;
}

/**
 * strdltn::Clip, an editor tab beside the song for one part: a piano roll for a melody, a step sequencer with an Euclid
 * ring for drums. The tab reads the part's string from the text (src/shared/clip.ts) and what the engine plays of the
 * part (`clipQuery`), and every gesture comes back as the whole new clip, written into the string as one undoable
 * edit. See "Clip editors" in doc/ARCHITECTURE.md.
 */
export class ClipEditors {
	private readonly tabs = new Set<ClipTab>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** One write at a time per song: each reads the text the last one left. */
	private writing: Promise<unknown> = Promise.resolve();

	constructor(
		context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: ClipActions,
	) {
		context.subscriptions.push(
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (!event.contentChanges.length) return;
				const uri = event.document.uri.toString();
				if (![...this.tabs].some((t) => t.document === event.document)) return;
				clearTimeout(this.timers.get(uri));
				this.timers.set(
					uri,
					setTimeout(() => {
						for (const tab of this.tabs) if (tab.document === event.document) this.send(tab);
					}, 250),
				);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				for (const tab of [...this.tabs]) if (tab.document === document) tab.surface.close();
			}),
		);
	}

	/** Opens the clip of chain `chain` (an index of `readChains`), or brings its tab to the front. `from`: the first cycle shown. */
	open(document: vscode.TextDocument, chain: number, from = 0): boolean {
		const text = lf(document.getText());
		const source = readClipSource(text, chain);
		if (!source) {
			void vscode.window.showInformationMessage('strdltn: this part plays no notes or drums a clip editor can show.');
			return false;
		}
		const key = laneKey(source.label);
		const existing = [...this.tabs].find((t) => t.document === document && laneKey(t.label) === key);
		if (existing) {
			if (from !== existing.from) {
				existing.from = from;
				void this.refresh(existing);
			}
			existing.surface.reveal();
			return true;
		}
		// One editor at a time, as the clip view of Live: the surface closes the one that was open.
		const surface = this.actions.surface(source.label || source.name);
		const tab: ClipTab = { surface, document, label: source.label, from, rows: [], writes: 0, overdub: false, input: 'all', octave: 0 };
		this.tabs.add(tab);
		surface.onMessage((message) => void this.handle(tab, message));
		surface.onClose(() => {
			this.stopRecording(tab);
			this.tabs.delete(tab);
		});
		return true;
	}

	/** The part under an offset of the text: the chain whose statement holds it. */
	chainAt(document: vscode.TextDocument, offset: number): number | undefined {
		const model = readChains(lf(document.getText()));
		if ('error' in model) return undefined;
		const index = model.chains.findIndex((c) => c.from <= offset && offset <= c.to);
		return index < 0 ? undefined : index;
	}

	/** An evaluation of the song ended: ask again what each of its parts plays. */
	evaluated(document: vscode.TextDocument): void {
		for (const tab of this.tabs) if (tab.document === document) void this.refresh(tab);
	}

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		for (const tab of this.tabs) {
			if (tab.document !== document) continue;
			tab.clock = clock;
			this.post(tab, { type: 'clock', ...clock });
		}
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		for (const tab of this.tabs) {
			if (tab.document !== document) continue;
			if (!on) {
				// The song stopped: what was recorded so far is written. An arm that had not started waits for the next play.
				if (tab.recording?.phase === 'recording') void this.finishRecording(tab);
				else if (tab.recording) Object.assign(tab.recording, { phase: 'waiting', countIn: undefined, start: undefined, end: undefined, takes: [], last: undefined });
				tab.clock = undefined;
			}
			this.post(tab, { type: 'playing', on });
		}
	}

	private inputs: string[] = [];

	/** The MIDI inputs of the machine changed: the tabs' input lists follow. */
	setInputs(inputs: string[]): void {
		this.inputs = inputs;
		for (const tab of this.tabs) this.sendRecord(tab);
	}

	/**
	 * A message from a MIDI input, from a port or injected by the test API (the same path through the MIDI bridge): a
	 * note on or off for every recording that takes this input. Any channel.
	 */
	midiIn(port: string, bytes: number[], at: number): void {
		const kind = bytes[0] & 0xf0;
		if (kind !== 0x90 && kind !== 0x80) return;
		const on = kind === 0x90 && (bytes[2] ?? 0) > 0;
		for (const tab of this.tabs) {
			const rec = tab.recording;
			if (!rec || rec.input === 'keys' || (rec.input !== 'all' && rec.input !== port)) continue;
			this.take(tab, bytes[1] ?? 0, on ? (bytes[2] ?? 0) : 0, on, at);
		}
	}

	/** What the tabs show, for the integration test. */
	current(): { label: string; song: string; line?: string; model?: ClipModel; state?: Extract<FromClip, { type: 'state' }>; refused?: string; writes: number; visible: boolean; record: RecordView }[] {
		return [...this.tabs].map((tab) => {
			const text = lf(tab.document.getText());
			const found = this.find(tab, text);
			const model = found ? this.model(tab, text, found.chain, found.source) : undefined;
			return { label: tab.label, song: vscode.workspace.asRelativePath(tab.document.uri), line: model?.line, model, state: tab.state, refused: tab.refused, writes: tab.writes, visible: tab.surface.visible, record: this.recordView(tab) };
		});
	}

	/** Brings a tab to the front and returns what its page reports after it has drawn. For the integration test. */
	async show(label: string): Promise<Extract<FromClip, { type: 'state' }> | undefined> {
		const tab = [...this.tabs].find((t) => laneKey(t.label) === laneKey(label));
		if (!tab) return undefined;
		tab.surface.reveal();
		tab.state = undefined;
		for (let i = 0; i < 30 && !tab.state; i++) {
			this.post(tab, { type: 'report' });
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		return tab.state;
	}

	/** A message as the page of the tab of `label` would send it, and the write it made. For the integration test. */
	async receive(label: string, message: FromClip): Promise<boolean> {
		const tab = [...this.tabs].find((t) => laneKey(t.label) === laneKey(label));
		if (!tab) return false;
		await this.handle(tab, message);
		await this.writing;
		return true;
	}

	closeAll(): void {
		for (const tab of [...this.tabs]) tab.surface.close();
	}

	// ---- recording -------------------------------------------------------------------------------------------------

	/** The song's cycle as heard at `at` (epoch ms), from the engine's last clock; undefined while the song does not play. */
	private heard(tab: ClipTab, at: number): number | undefined {
		const clock = tab.clock;
		if (!clock || !this.actions.isPlaying(tab.document)) return undefined;
		return clock.cycle + ((at - clock.at) / 1000) * clock.cps - RECORD_LATENCY * clock.cps;
	}

	private async arm(tab: ClipTab, message: Extract<FromClip, { type: 'record' }>): Promise<void> {
		if (!message.on) {
			if (tab.recording?.phase === 'recording') return this.finishRecording(tab);
			if (tab.recording) tab.result = 'recording cancelled';
			this.stopRecording(tab);
			return this.sendRecord(tab);
		}
		if (tab.recording) return;
		tab.overdub = message.overdub;
		tab.input = message.input;
		tab.result = undefined;
		tab.recording = { overdub: message.overdub, input: message.input, snap: Math.max(1, Math.round(message.snap)), phase: 'waiting', takes: [], held: new Map(), timer: setInterval(() => this.tick(tab), 50) };
		this.sendRecord(tab);
		if (message.input !== 'keys') {
			const inputs = await this.actions.listen(message.input);
			if (inputs) this.setInputs(inputs);
		}
		if (!this.actions.isPlaying(tab.document)) this.actions.play(tab.document);
		this.tick(tab);
	}

	/** About 20 times a second while armed: the count-in, the end of the recording, and what the tab shows. */
	private tick(tab: ClipTab): void {
		const rec = tab.recording;
		if (!rec) return;
		const now = this.heard(tab, Date.now());
		if (now === undefined) return;
		if (rec.start === undefined) {
			const { countIn, start } = recordStart(now);
			rec.countIn = countIn;
			rec.start = start;
			rec.end = start + this.recordCycles(tab);
			this.output.appendLine(`clip: ${tab.label}: count-in from cycle ${countIn}, recording from ${start} to ${rec.end}`);
		}
		rec.phase = now < rec.countIn! ? 'waiting' : now < rec.start ? 'countIn' : 'recording';
		if (now >= rec.end!) return void this.finishRecording(tab);
		const view = this.recordView(tab);
		const key = JSON.stringify({ ...view, now: undefined, progress: view.progress === undefined ? undefined : Math.round(view.progress * 64) });
		if (key !== rec.last) {
			rec.last = key;
			this.post(tab, { type: 'record', view });
		}
	}

	/** The cycles a recording takes: the clip's length, one cycle for drums. */
	private recordCycles(tab: ClipTab): number {
		const found = this.find(tab, lf(tab.document.getText()));
		return found ? this.cyclesOf(tab, found.source) : 1;
	}

	/** A note on or off, from a MIDI input or a key of the tab. A second note on of a held pitch ends the first. */
	private take(tab: ClipTab, pitch: number, velocity: number, on: boolean, at: number): void {
		const rec = tab.recording;
		const cycle = this.heard(tab, at);
		if (!rec || cycle === undefined) return;
		const held = rec.held.get(pitch);
		if (held && held.off === undefined) held.off = cycle;
		rec.held.delete(pitch);
		if (on) {
			const take: Take = { on: cycle, pitch, velocity };
			rec.held.set(pitch, take);
			rec.takes.push(take);
		}
		this.tick(tab);
	}

	/** The recorded notes on the clip's grid, in the rows of the piano roll (degrees under a scale). */
	private recordedNotes(tab: ClipTab, end: number): RollNote[] | { error: string } {
		const rec = tab.recording;
		const found = this.find(tab, lf(tab.document.getText()));
		if (!rec || !found || rec.start === undefined) return [];
		const cycles = this.cyclesOf(tab, found.source);
		const notes = quantizeTakes(rec.takes, { from: tab.from, cycles, snap: rec.snap, start: rec.start, end: Math.max(rec.start, end) });
		if (found.source.call !== 'n') return notes;
		// superdough 1.3.0 plays a synth from `note` or `freq` only, so `n` without a scale is a sample number.
		if (!found.source.scale) return { error: '`n(...)` without `.scale(...)` holds no pitch, so a recording is not written: use `note(...)` or add a scale' };
		const scale = readScale(found.source.scale);
		if (!scale || found.source.scalePattern) return { error: `the scale "${found.source.scale}" is not one we can name, so the notes cannot be written as degrees` };
		return notes.map((n) => ({ ...n, pitch: midiToDegree(n.pitch, scale) }));
	}

	private recordView(tab: ClipTab): RecordView {
		const rec = tab.recording;
		const base: RecordView = { phase: 'off', overdub: tab.overdub, input: tab.input, inputs: this.inputs, notes: [], hits: [], octave: tab.octave, ...(tab.result ? { result: tab.result } : {}) };
		if (!rec) return base;
		const view: RecordView = { ...base, phase: rec.phase, overdub: rec.overdub, input: rec.input };
		const now = this.heard(tab, Date.now());
		if (rec.start === undefined || rec.end === undefined || now === undefined) return view;
		view.now = Math.round(now * 1000) / 1000;
		view.start = rec.start;
		view.end = rec.end;
		if (rec.phase !== 'recording') view.beats = Math.max(1, Math.ceil((rec.start - now) * 4 - 1e-9));
		else view.progress = Math.max(0, Math.min(1, (now - rec.start) / (rec.end - rec.start)));
		const found = this.find(tab, lf(tab.document.getText()));
		if (found?.source.kind === 'drums') {
			const drums = this.drumsNow(tab);
			const sounds = drums?.rows.map((r) => r.sound) ?? [];
			const steps = drums?.steps ?? 16;
			for (const take of rec.takes) {
				const row = drumRowFor(take.pitch, sounds);
				if (row === undefined || take.on < rec.start - 0.5 / steps) continue;
				const step = Math.round((Math.max(rec.start, take.on) - tab.from) * steps);
				view.hits.push({ row, step: ((step % steps) + steps) % steps });
			}
		} else {
			const notes = this.recordedNotes(tab, now);
			if (Array.isArray(notes)) view.notes = notes;
		}
		return view;
	}

	/** The drums the tab shows now: the string's rows, with the rows the tab keeps and its step count. */
	private drumsNow(tab: ClipTab) {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) return undefined;
		const drums = this.model(tab, text, found.chain, found.source).drums;
		return drums && found.source.kind === 'drums' ? drums : undefined;
	}

	private stopRecording(tab: ClipTab): void {
		if (!tab.recording) return;
		clearInterval(tab.recording.timer);
		tab.recording = undefined;
	}

	/** The end of a recording (its length, the Record button, the song stopped): what was heard goes into the line. */
	private async finishRecording(tab: ClipTab): Promise<void> {
		const rec = tab.recording;
		if (!rec) return;
		this.stopRecording(tab);
		const now = this.heard(tab, Date.now()) ?? rec.end ?? 0;
		const end = Math.min(rec.end ?? 0, now);
		const found = this.find(tab, lf(tab.document.getText()));
		let message: Extract<FromClip, { type: 'notes' | 'drums' }> | undefined;
		let result = 'nothing heard';
		if (rec.start === undefined || end <= rec.start - 0.5 / rec.snap) result = 'stopped before the recording started';
		else if (found?.source.kind === 'drums') {
			const drums = this.drumsNow(tab);
			if (drums) {
				const next = recordDrums(drums, rec.takes, { from: tab.from, start: rec.start, end }, rec.overdub);
				const hits = rec.takes.filter((t) => drumRowFor(t.pitch, drums.rows.map((r) => r.sound)) !== undefined).length;
				if (next !== drums) {
					message = { type: 'drums', drums: next };
					result = `${hits} hit${hits === 1 ? '' : 's'} written${rec.overdub ? ' (overdub)' : ''}`;
				} else if (rec.takes.length) result = 'no note matched a row (C1 = the first row, or the GM drum note of a row)';
			}
		} else if (found) {
			tab.recording = rec;
			const recorded = this.recordedNotes(tab, end);
			tab.recording = undefined;
			if (!Array.isArray(recorded)) result = recorded.error;
			else if (recorded.length) {
				const cycles = this.cyclesOf(tab, found.source);
				const melody = readMelody(found.source, cycles, tab.from);
				const existing = 'error' in melody ? [] : melody.notes;
				const notes = mergeNotes(existing, recorded, rec.overdub);
				const velocity = !('error' in melody) && melody.velocityWritable && recordedVelocity(rec.overdub ? notes : recorded, found.source.velocity?.kind === 'string');
				message = { type: 'notes', notes, velocity };
				result = `${recorded.length} note${recorded.length === 1 ? '' : 's'} written${rec.overdub ? ' (overdub)' : ''}`;
			}
		}
		tab.result = result;
		this.output.appendLine(`clip: ${tab.label}: recording ended: ${result}`);
		if (message) {
			const write = message;
			this.writing = this.writing.then(() => this.write(tab, write)).catch((error) => this.output.appendLine(`clip: ${(error as Error).message}`));
			await this.writing;
			if (tab.refused) tab.result = `not written: ${tab.refused}`;
		}
		this.sendRecord(tab);
	}

	private sendRecord(tab: ClipTab): void {
		this.post(tab, { type: 'record', view: this.recordView(tab) });
	}

	private async handle(tab: ClipTab, message: FromClip): Promise<void> {
		switch (message.type) {
			case 'ready':
				await this.refresh(tab);
				if (this.actions.isPlaying(tab.document)) this.post(tab, { type: 'playing', on: true });
				this.sendRecord(tab);
				return;
			case 'record':
				return this.arm(tab, message);
			case 'recordOptions':
				tab.overdub = message.overdub;
				tab.input = message.input;
				if (tab.recording) {
					tab.recording.overdub = message.overdub;
					if (tab.recording.input !== message.input && message.input !== 'keys') void this.actions.listen(message.input);
					tab.recording.input = message.input;
				}
				return this.sendRecord(tab);
			case 'key':
				return this.take(tab, message.pitch, message.on ? KEY_VELOCITY : 0, message.on, Date.now());
			case 'octave':
				tab.octave = message.octave;
				return this.sendRecord(tab);
			case 'renderMidi': {
				const text = lf(tab.document.getText());
				const model = readChains(text);
				const found = this.find(tab, text);
				if (found && !('error' in model)) this.actions.renderMidi(tab.document, engineLabel(model.chains, found.chain));
				return;
			}
			case 'length':
				tab.cycles = message.cycles;
				await this.refresh(tab);
				return;
			case 'notes':
			case 'drums':
				this.writing = this.writing.then(() => this.write(tab, message)).catch((error) => this.output.appendLine(`clip: ${(error as Error).message}`));
				await this.writing;
				return;
			case 'state':
				tab.state = message;
				return;
			case 'log':
				this.output.appendLine(`clip: ${message.message}`);
				return;
		}
	}

	private async write(tab: ClipTab, message: Extract<FromClip, { type: 'notes' | 'drums' }>): Promise<void> {
		const document = tab.document;
		const text = lf(document.getText());
		const found = this.find(tab, text);
		if (!found) return this.refuse(tab, 'the part is gone from the code');
		const { source } = found;
		let result: { edits: TextEdit[] } | { refused: string };
		if (message.type === 'notes') {
			const cycles = this.cyclesOf(tab, source);
			const melody = readMelody(source, cycles, tab.from);
			if ('error' in melody) return this.refuse(tab, melody.error);
			result = melodyEdits(text, source, message.notes, cycles, { style: melody.style, flats: melody.flats, velocity: message.velocity, from: tab.from });
		} else {
			tab.rows = [...new Set([...tab.rows, ...message.drums.rows.map((r) => r.sound)])];
			tab.steps = message.drums.steps;
			result = drumEdits(text, source, message.drums);
		}
		if ('refused' in result) return this.refuse(tab, result.refused);
		// The same text again (a step count that loses nothing) is no edit: no undo step, no evaluation.
		const changes = result.edits.filter((e) => text.slice(e.from, e.to) !== e.insert);
		tab.refused = undefined;
		if (!changes.length) return this.send(tab);
		const edit = new vscode.WorkspaceEdit();
		for (const change of changes) {
			const from = lineColumn(text, change.from);
			const to = lineColumn(text, change.to);
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		}
		if (!(await vscode.workspace.applyEdit(edit))) return this.refuse(tab, 'VS Code did not take the edit');
		tab.writes++;
		tab.refused = undefined;
		this.actions.evaluate(document);
		this.send(tab);
	}

	private refuse(tab: ClipTab, reason: string): void {
		tab.refused = reason;
		this.output.appendLine(`clip: ${tab.label}: not written: ${reason}`);
		this.post(tab, { type: 'refused', reason });
		this.send(tab);
	}

	/** The part of the tab in the text now: by its label, then without mute and solo marks. */
	private find(tab: ClipTab, text: string): { chain: number; source: ClipSource } | undefined {
		const model = readChains(text);
		if ('error' in model) return undefined;
		let index = model.chains.findIndex((c) => c.label === tab.label);
		if (index < 0) index = model.chains.findIndex((c) => laneKey(c.label) === laneKey(tab.label));
		if (index < 0) return undefined;
		const source = readClipSource(text, index);
		if (!source) return undefined;
		// A part renamed `$kick` -> `_$kick` by its M button keeps its tab.
		tab.label = source.label;
		return { chain: index, source };
	}

	/** The cycles shown: chosen in the toolbar, else the string's own period (1 for drums). */
	private cyclesOf(tab: ClipTab, source: ClipSource): number {
		if (source.kind === 'drums') return 1;
		if (tab.cycles) return tab.cycles;
		const probe = readMelody(source, 1, tab.from);
		return 'error' in probe ? 1 : Math.min(16, probe.period);
	}

	/** Asks the engine what the part plays, then sends the model. */
	private async refresh(tab: ClipTab): Promise<void> {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (found) {
			const model = readChains(text);
			const chains = 'error' in model ? [] : model.chains;
			const cycles = this.cyclesOf(tab, found.source);
			const haps = await this.actions.query(tab.document, engineLabel(chains, found.chain), tab.from, cycles);
			tab.played = haps?.map((h) => ({
				start: h.begin - tab.from,
				length: h.end - h.begin,
				...(h.note === undefined ? {} : { pitch: h.note }),
				...(h.velocity === undefined ? {} : { velocity: h.velocity }),
				...(h.sound === undefined ? {} : { sound: h.sound }),
			}));
		}
		this.send(tab);
	}

	private send(tab: ClipTab): void {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) {
			this.post(tab, { type: 'refused', reason: `${tab.label} is gone from the code` });
			return;
		}
		this.post(tab, { type: 'model', model: this.model(tab, text, found.chain, found.source) });
	}

	private model(tab: ClipTab, text: string, chain: number, source: ClipSource): ClipModel {
		const model = readChains(text);
		const info: MixerChain | undefined = 'error' in model ? undefined : model.chains[chain];
		const cycles = this.cyclesOf(tab, source);
		const notices: string[] = [];
		if (source.transforms.length) notices.push(`after the string: ${source.transforms.map((t) => `.${t}()`).join(' ')}. The grid edits the string; grey notes are what plays besides`);
		const scaleSteps = readScale(source.scale);
		if (source.call === 'n' && source.scale && !scaleSteps) notices.push(`scale "${source.scale}" is not one we can name: rows show degrees only`);
		if (source.scalePattern) notices.push('the scale changes (a pattern): rows show degrees only');
		const base: ClipModel = {
			song: tab.document.uri.path.split('/').pop() ?? '',
			label: source.label,
			name: source.name,
			color: source.color,
			kind: source.kind,
			editable: false,
			notices,
			...(source.bank ? { bank: source.bank } : {}),
			...(source.scale ? { scale: source.scale } : {}),
			...(scaleSteps ? { scaleSteps } : {}),
			from: tab.from,
			cycles,
			lengths: [...new Set([...LENGTHS, cycles])].sort((a, b) => a - b),
			...(tab.played ? { played: tab.played } : {}),
			line: info ? text.slice(info.from, info.to) : '',
		};
		if (source.kind === 'melody') {
			const melody = readMelody(source, cycles, tab.from);
			if ('error' in melody) {
				return { ...base, reason: melody.error, melody: { notes: playedNotes(tab.played), style: 'names', flats: false, velocityWritable: false, grid: 16 } };
			}
			if (!melody.velocityWritable) notices.push('the velocity is set by code: the lane is not written');
			return { ...base, editable: true, melody: { notes: melody.notes, style: melody.style, flats: melody.flats, velocityWritable: melody.velocityWritable, grid: melody.grid } };
		}
		let drums = readDrums(source);
		if (!('error' in drums) && tab.steps && tab.steps !== drums.steps) {
			// `hh*8` reads back on 16 steps; shown on the 8 the user chose while no hit is lost.
			const count = (d: { rows: { hits: number[] }[] }) => d.rows.reduce((n, r) => n + r.hits.filter((h) => h > 0).length, 0);
			const moved = setSteps(drums, tab.steps);
			if (count(moved) === count(drums)) drums = moved;
		}
		if ('error' in drums) {
			const grid = drumsOnGrid((tab.played ?? []).filter((p) => p.sound && p.start >= 0 && p.start < 1).map((p) => ({ begin: p.start, value: p.sound!, chance: 1 })));
			return { ...base, reason: drums.error, drums: 'error' in grid ? { steps: 16, rows: [], merged: false } : { ...grid, merged: false } };
		}
		// Rows the tab showed before stay, empty, so a row cleared by hand can be filled again.
		for (const sound of tab.rows) if (!drums.rows.some((r) => r.sound === sound)) drums.rows.push({ sound, hits: new Array(drums.steps).fill(0) });
		tab.rows = drums.rows.map((r) => r.sound);
		return { ...base, editable: true, drums };
	}

	private post(tab: ClipTab, message: ToClip): void {
		tab.surface.post(message);
	}
}

/** The label the engine keys a part by: as written, and `$#n` for the n-th `$:` (as `tagChains` numbers them). */
export function engineLabel(chains: MixerChain[], index: number): string {
	const chain = chains[index];
	if (!chain) return '';
	if (chain.bare) return '';
	if (chain.label !== '$') return chain.label;
	return `$#${chains.slice(0, index).filter((c) => c.label === '$').length}`;
}

/** What the engine plays, as notes of a read-only piano roll. */
function playedNotes(played: PlayedNote[] | undefined) {
	return (played ?? []).filter((p) => p.pitch !== undefined).map((p) => ({ start: p.start, length: p.length, pitch: Math.round(p.pitch!), velocity: p.velocity ?? 1, chance: 1 }));
}
