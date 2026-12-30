import * as vscode from 'vscode';
import { laneKey } from '../shared/arrangement';
import { type MixerChain, readChains } from '../shared/chains';
import { type ClipSource, readClipSource, type TextEdit } from '../shared/clip';
import { buildClipModel } from '../shared/clipModel';
import type { ClipModel, FromClip, RecordView, ToClip } from '../shared/clipView';
import { type ClockSnapshot } from '../shared/controls';
import { clipEntryAt, drumChains, drumGroups, openingClip, playingClip, sceneBar } from '../shared/drumScene';
import type { MidiMonitor } from '../shared/midiIn';
import { KEY_VELOCITY } from '../shared/midiRecord';
import { clipCycle, partForms } from '../shared/partClips';
import { melodyEdits, readMelody } from '../shared/pianoroll';
import type { ClipHap } from '../shared/protocol';
import { scaleLockEdits, scaleUnlockEdits } from '../shared/scaleLock';
import { withSongScale } from '../shared/songScale';
import { drumPartEdits } from '../shared/rack/drums';
import { lf } from '../shared/sync';
import { viewMessageProblem } from '../shared/viewMessages';
import { ClipRecorder } from './clipRecorder';
import type { MachineControls } from './machine';
import type { ClipSurface, ClipTab } from './clipTab';
import type { MidiBridge } from './midi';
import { applyEdits } from './textEdits';

export interface ClipActions {
	/** What the engine of the song plays of part `label` (`$#0` for the first `$:`), or undefined when no engine has it. */
	query(document: vscode.TextDocument, label: string, from: number, cycles: number): Promise<ClipHap[] | undefined>;
	/** Evaluates the song again where it plays, so an edit is heard at once. */
	evaluate(document: vscode.TextDocument): void;
	isPlaying(document: vscode.TextDocument): boolean;
	/** Starts the song, for a recording armed while it is stopped. */
	play(document: vscode.TextDocument): void;
	/** The inputs a recording hears (`onInput`), opens (`listenInputs`: `all` or a port's name) and lists in Music Controls. */
	midi: Pick<MidiBridge, 'onInput' | 'onPorts' | 'listenInputs'>;
	/** The engine of the song plays the armed part's input through the part while armed (undefined: none), at once. */
	monitor(document: vscode.TextDocument, monitor: MidiMonitor | undefined): void;
	/** Overdub and the input a recording takes, from Music Controls; it shows the clip armed. */
	machine: MachineControls;
	/** Render to .mid of one part (its engine label). */
	renderMidi(document: vscode.TextDocument, label: string): void;
	/** A place to draw the editor of a part, closing the one that was open: the popup over the song's viewport. Undefined without a page. */
	surface(document: vscode.TextDocument, title: string): ClipSurface | undefined;
	/** Another drum part's group was clicked in the step sequencer, so that part is edited now: the Rack follows. */
	selected(document: vscode.TextDocument, chain: number): void;
}

export type { ClipSurface } from './clipTab';

/**
 * Where a part armed by its A button records with no editor open: it draws nothing, and the end of the take (the
 * `record` view going off) closes it. An editor opened on the part meanwhile takes its place.
 */
class ArmSurface implements ClipSurface {
	readonly visible = false;
	private closed?: () => void;

	post(message: ToClip): void {
		if (message.type === 'record' && message.view.phase === 'off') this.close();
	}

	reveal(): void {}

	onMessage(): void {}

	onClose(listener: () => void): void {
		this.closed = listener;
	}

	close(): void {
		const closed = this.closed;
		this.closed = undefined;
		closed?.();
	}
}

/**
 * The clip editor of one part, in a popup over the song's viewport: a piano roll for a melody, a step sequencer with an
 * Euclid ring for drums. The editor reads the part's string from the text (src/shared/clip.ts) and what the engine plays of the
 * part (`clipQuery`), and every gesture comes back as the whole new clip, written into the string as one undoable
 * edit. See "Clip editors" in doc/ARCHITECTURE.md.
 */
export class ClipEditors {
	private readonly tabs = new Set<ClipTab>();
	/** The model each tab was sent last, as JSON. */
	private readonly sent = new WeakMap<ClipTab, string>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** The last clock of each song's engine, by URI. */
	private readonly clocks = new Map<string, ClockSnapshot>();
	/** One write at a time per song: each reads the text the last one left. */
	private writing: Promise<unknown> = Promise.resolve();
	private readonly recorder: ClipRecorder;

	constructor(
		context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: ClipActions,
	) {
		this.recorder = new ClipRecorder({
			output,
			actions,
			tabs: () => this.tabs,
			find: (tab, text) => this.find(tab, text),
			cyclesOf: (tab, source) => this.cyclesOf(tab, source),
			drums: (tab) => this.drumsNow(tab),
			write: (tab, message) => this.queue(() => this.write(tab, message)),
			post: (tab, message) => this.post(tab, message),
			headless: (tab) => tab.surface instanceof ArmSurface,
			armed: (tab) => this.monitor(tab),
		});
		for (const setting of [actions.machine.overdub, actions.machine.recordInput]) setting.onChange(() => this.recorder.followSettings());
		context.subscriptions.push(
			// Recording into a clip hears every open input, and Music Controls list the inputs.
			actions.midi.onInput((message) => this.recorder.midiIn(message.port, message.bytes, message.at)),
			actions.midi.onPorts((ports) => this.recorder.setInputs(ports.inputs)),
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

	/**
	 * Opens the clip of chain `chain` (an index of `readChains`), or brings its editor to the front. `from`: the first
	 * cycle shown. `clip`: which clip of a part in clip form; else the one `cursor` (an offset of the text) is in.
	 */
	open(document: vscode.TextDocument, chain: number, { from = 0, clip, cursor }: { from?: number; clip?: string; cursor?: number } = {}): boolean {
		const text = lf(document.getText());
		const source = readClipSource(text, chain, this.openingClip(document, text, chain, clip, cursor));
		// A clip asked for by a double click shows the scene of its bar; else the bar playing now, if any.
		const now = this.cycleNow(document);
		const scene = clip !== undefined ? from : now === undefined ? undefined : Math.floor(now);
		if (!source) {
			void vscode.window.showInformationMessage('strdltn: this part plays no notes or drums a clip editor can show.');
			return false;
		}
		const key = laneKey(source.label);
		const existing = [...this.tabs].find((t) => t.document === document && laneKey(t.label) === key);
		if (existing?.surface instanceof ArmSurface) {
			// The part was armed by its A button: the editor shows the take under way.
			const surface = this.actions.surface(document, source.label || source.name);
			if (surface) this.attach(existing, surface);
		}
		if (existing) {
			if (from !== existing.from || source.clip !== existing.clip) {
				existing.from = from;
				existing.clip = source.clip;
				existing.scene = scene;
				void this.refresh(existing);
			}
			existing.surface.reveal();
			return true;
		}
		// One editor at a time, as the clip view of Live: the surface closes the one that was open.
		const surface = this.actions.surface(document, source.label || source.name);
		if (!surface) return false;
		const tab: ClipTab = { surface, document, label: source.label, clip: source.clip, follow: false, scene, from, rows: [], writes: 0, octave: 0 };
		this.tabs.add(tab);
		this.attach(tab, surface);
		return true;
	}

	/** The tab is drawn on `surface` from now on: its messages come here, and its closing ends the tab. */
	private attach(tab: ClipTab, surface: ClipSurface): void {
		tab.surface = surface;
		surface.onMessage((message) => void this.handle(tab, message));
		surface.onClose(() => {
			// An editor that took the place of an arm's surface: the arm's surface closing ends nothing.
			if (tab.surface !== surface) return;
			this.tabs.delete(tab);
			// A take under way is written as the Record button would write it; an arm that has not started is called off.
			// A closed document has nowhere to write to.
			if (tab.recording?.phase === 'recording' && !tab.document.isClosed) void this.recorder.finishRecording(tab);
			else this.recorder.stopRecording(tab);
		});
	}

	/**
	 * A of part `chain`: arms its recording as the editor's Rec does, with no editor open (or in the open one), or ends
	 * the take armed (written when it was recording). One part is armed at a time: arming another ends the first.
	 */
	armPart(document: vscode.TextDocument, chain: number): void {
		const text = lf(document.getText());
		const model = readChains(text);
		const label = 'error' in model ? undefined : model.chains[chain]?.label;
		if (label === undefined || !readClipSource(text, chain)) {
			void vscode.window.setStatusBarMessage('strdltn: this part plays no notes or drums to record into', 5000);
			return;
		}
		let tab = [...this.tabs].find((t) => t.document === document && laneKey(t.label) === laneKey(label));
		if (tab?.recording) return void this.recorder.arm(tab, { type: 'record', on: false, snap: 1 });
		this.stopTakes();
		if (!tab) {
			tab = { surface: new ArmSurface(), document, label, clip: this.playingClip(document, chain), follow: false, from: 0, rows: [], writes: 0, octave: 0 };
			this.tabs.add(tab);
			this.attach(tab, tab.surface);
		}
		void this.recorder.arm(tab, { type: 'record', on: true, snap: this.snapOf(tab) });
	}

	/** The grid a take of a part with no editor snaps to: the step count of drums, else the notes' own grid. */
	private snapOf(tab: ClipTab): number {
		const found = this.find(tab, lf(tab.document.getText()));
		if (!found) return 16;
		if (found.source.kind === 'drums') return this.drumsNow(tab)?.steps ?? 16;
		const melody = readMelody(found.source, this.cyclesOf(tab, found.source), found.at);
		return 'error' in melody || !melody.notes.length ? 16 : melody.grid;
	}

	/** What the engine of the armed part's song plays of the input; sent only when it changes, each change evaluated. */
	private monitored?: { document: vscode.TextDocument; key: string };
	private monitor(tab: ClipTab | undefined): void {
		const found = tab?.recording && this.find(tab, lf(tab.document.getText()));
		const input = tab?.recording?.input;
		const next = tab && found && input && input !== 'keys' ? { document: tab.document, chain: found.chain, port: input } : undefined;
		const key = next ? `${next.document.uri}#${next.chain}#${next.port}` : '';
		if (key === (this.monitored?.key ?? '')) return;
		if (this.monitored && this.monitored.document !== next?.document) this.actions.monitor(this.monitored.document, undefined);
		this.monitored = next && { document: next.document, key };
		if (next) this.actions.monitor(next.document, { chain: next.chain, port: next.port });
	}

	/** The part under an offset of the text: the chain whose statement holds it, or whose clips object does. */
	chainAt(document: vscode.TextDocument, offset: number): number | undefined {
		const text = lf(document.getText());
		const model = readChains(text);
		if ('error' in model) return undefined;
		const index = model.chains.findIndex((c) => c.from <= offset && offset <= c.to);
		if (index >= 0) return index;
		const owner = partForms(text).findIndex((f) => f.form === 'clips' && clipEntryAt(f.clips, offset) !== undefined);
		return owner < 0 ? undefined : owner;
	}

	/** The clip of chain `chain` that plays now, else its first: what the Rack's Sequence card shows. */
	playingClip(document: vscode.TextDocument, chain: number): string | undefined {
		return this.openingClip(document, lf(document.getText()), chain, undefined, undefined);
	}

	/** The clip an editor opens on (src/shared/drumScene.ts `openingClip`), with the cursor of either editor. */
	private openingClip(document: vscode.TextDocument, text: string, chain: number, asked: string | undefined, cursor: number | undefined): string | undefined {
		const form = partForms(text)[chain];
		if (form?.form !== 'clips') return asked;
		return openingClip(form.clips, { asked, cursor, cycle: this.cycleNow(document) });
	}

	/** The song's cycle now, from the last clock of the engine; undefined while it does not play. */
	private cycleNow(document: vscode.TextDocument): number | undefined {
		const clock = this.clocks.get(document.uri.toString());
		if (!clock || !this.actions.isPlaying(document)) return undefined;
		return clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps;
	}

	/** An evaluation of the song ended: ask again what each of its parts plays. */
	evaluated(document: vscode.TextDocument): void {
		for (const tab of this.tabs) if (tab.document === document) void this.refresh(tab);
	}

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		this.clocks.set(document.uri.toString(), clock);
		for (const tab of this.tabs) {
			if (tab.document !== document) continue;
			tab.clock = clock;
			this.post(tab, { type: 'clock', ...clock });
			if (tab.follow) this.follow(tab, clock.cycle);
		}
	}

	/** Follow: at each new bar the tab takes the clip playing, and the step sequencer that bar's scene. */
	private follow(tab: ClipTab, cycle: number): void {
		const bar = Math.floor(cycle);
		if (bar === tab.followBar) return;
		tab.followBar = bar;
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		const form = found && partForms(text)[found.chain];
		if (!found || form?.form !== 'clips') return;
		const key = playingClip(form.clips, bar);
		tab.scene = bar;
		if (key && key !== tab.clip) {
			tab.clip = key;
			tab.rows = [];
			void this.refresh(tab);
		} else if (found.source.kind === 'drums') this.send(tab, true);
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		if (!on) this.clocks.delete(document.uri.toString());
		for (const tab of this.tabs) {
			if (tab.document !== document) continue;
			if (!on) {
				// The song stopped: what was recorded so far is written. An arm that had not started waits for the next play.
				if (tab.recording?.phase === 'recording') void this.recorder.finishRecording(tab);
				else this.recorder.waitAgain(tab);
				tab.clock = undefined;
				tab.followBar = undefined;
			}
			this.post(tab, { type: 'playing', on });
		}
	}

	/** Stop in Music Controls or the title bar: a take being recorded is written, an armed one is called off. The songs of those takes, which stop too. */
	stopTakes(): vscode.TextDocument[] {
		const songs = new Set<vscode.TextDocument>();
		for (const tab of [...this.tabs]) {
			if (!tab.recording) continue;
			songs.add(tab.document);
			void this.recorder.arm(tab, { type: 'record', on: false, snap: 1 });
		}
		return [...songs];
	}

	/** What the tabs show, for the integration test. */
	current(): { label: string; song: string; line?: string; model?: ClipModel; state?: Extract<FromClip, { type: 'state' }>; refused?: string; writes: number; visible: boolean; record: RecordView }[] {
		return [...this.tabs].map((tab) => {
			const text = lf(tab.document.getText());
			const found = this.find(tab, text);
			const model = found ? this.model(tab, text, found) : undefined;
			return { label: tab.label, song: vscode.workspace.asRelativePath(tab.document.uri), line: model?.line, model, state: tab.state, refused: tab.refused, writes: tab.writes, visible: tab.surface.visible, record: this.recorder.recordView(tab) };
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

	/** The drums the tab shows now: the string's rows, with the rows the tab keeps and its step count. */
	private drumsNow(tab: ClipTab) {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) return undefined;
		const drums = this.model(tab, text, found, false).drums;
		return drums && found.source.kind === 'drums' ? drums : undefined;
	}

	/** Runs `job` after the writes before it, so each reads the text the last one left. */
	private queue(job: () => Promise<void>): Promise<unknown> {
		this.writing = this.writing.then(job).catch((error) => this.output.appendLine(`clip: ${(error as Error).message}`));
		return this.writing;
	}

	private async handle(tab: ClipTab, message: FromClip): Promise<void> {
		const problem = viewMessageProblem('clip', message);
		if (problem) return this.output.appendLine(`clip: message dropped: ${problem}`);
		switch (message.type) {
			case 'ready':
				await this.refresh(tab);
				if (this.actions.isPlaying(tab.document)) this.post(tab, { type: 'playing', on: true });
				this.recorder.sendRecord(tab);
				return;
			case 'record':
				return this.recorder.arm(tab, message);
			case 'key':
				return this.recorder.take(tab, message.pitch, message.on ? KEY_VELOCITY : 0, message.on, Date.now());
			case 'octave':
				tab.octave = message.octave;
				return this.recorder.sendRecord(tab);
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
			case 'clip':
				tab.clip = message.clip;
				tab.follow = false;
				tab.rows = [];
				return this.refresh(tab);
			case 'follow':
				tab.follow = message.on;
				tab.followBar = undefined;
				if (message.on && tab.clock) this.follow(tab, tab.clock.cycle);
				return this.send(tab);
			case 'drums':
				if (message.part && laneKey(message.part.label) !== laneKey(tab.label)) return this.select(tab, message);
			// falls through: an edit of the selected part
			case 'notes':
			case 'scaleLock':
				await this.queue(() => (message.type === 'scaleLock' ? this.scaleLock(tab, message) : this.write(tab, message)));
				return;
			case 'state':
				tab.state = message;
				return;
			case 'log':
				this.output.appendLine(`clip: ${message.message}`);
				return;
		}
	}

	/** A step of another drum part's group: that part becomes the tab's part, then its clip is written. */
	private async select(tab: ClipTab, message: Extract<FromClip, { type: 'drums' }>): Promise<void> {
		const part = message.part!;
		Object.assign(tab, { label: part.label, clip: part.clip, rows: [], steps: undefined, cycles: undefined, played: undefined, refused: undefined });
		const found = this.find(tab, lf(tab.document.getText()));
		if (found) this.actions.selected(tab.document, found.chain);
		await this.queue(() => this.write(tab, message));
		await this.refresh(tab);
	}

	private async write(tab: ClipTab, message: Extract<FromClip, { type: 'notes' | 'drums' }>): Promise<void> {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) return this.refuse(tab, 'the part is gone from the code');
		const { source } = found;
		let result: { edits: TextEdit[] } | { refused: string };
		if (message.type === 'notes') {
			const cycles = this.cyclesOf(tab, source);
			const melody = readMelody(source, cycles, found.at);
			if ('error' in melody) return this.refuse(tab, melody.error);
			result = melodyEdits(text, source, message.notes, cycles, { style: melody.style, flats: melody.flats, velocity: message.velocity, from: found.at });
		} else {
			tab.rows = [...new Set([...tab.rows, ...message.drums.rows.map((r) => r.sound)])];
			tab.steps = message.drums.steps;
			result = drumPartEdits(text, source, message.drums);
		}
		return this.apply(tab, text, result);
	}

	/** The Scale button: the part's string converted to degrees of a scale, or back to note names. */
	private async scaleLock(tab: ClipTab, message: Extract<FromClip, { type: 'scaleLock' }>): Promise<void> {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) return this.refuse(tab, 'the part is gone from the code');
		const result = message.scale ? scaleLockEdits(text, found.source, { name: message.scale, follow: !!message.follow }) : scaleUnlockEdits(text, found.source);
		return this.apply(tab, text, result);
	}

	/** Edits made on `text` as one undo step, then an evaluation and a new model. */
	private async apply(tab: ClipTab, text: string, result: { edits: TextEdit[] } | { refused: string }): Promise<void> {
		if ('refused' in result) return this.refuse(tab, result.refused);
		// The same text again (a step count that loses nothing) is no edit: no undo step, no evaluation.
		const changes = result.edits.filter((e) => text.slice(e.from, e.to) !== e.insert);
		tab.refused = undefined;
		if (!changes.length) return this.send(tab);
		if (!(await applyEdits(tab.document, text, { edits: changes }))) return this.refuse(tab, 'VS Code did not take the edit');
		tab.writes++;
		this.actions.evaluate(tab.document);
		this.send(tab);
	}

	private refuse(tab: ClipTab, reason: string): void {
		tab.refused = reason;
		this.output.appendLine(`clip: ${tab.label}: not written: ${reason}`);
		this.post(tab, { type: 'refused', reason });
		this.send(tab);
	}

	/**
	 * The part of the tab in the text now: by its label, then without mute and solo marks. `at`: the cycle of its string that
	 * plays at the first bar shown.
	 */
	private find(tab: ClipTab, text: string): { chain: number; source: ClipSource; at: number } | undefined {
		const model = readChains(text);
		if ('error' in model) return undefined;
		let index = model.chains.findIndex((c) => c.label === tab.label);
		if (index < 0) index = model.chains.findIndex((c) => laneKey(c.label) === laneKey(tab.label));
		if (index < 0) return undefined;
		const read = readClipSource(text, index, tab.clip);
		if (!read) return undefined;
		const source = withSongScale(text, read);
		// A part renamed `$kick` -> `_$kick` by its M button keeps its tab.
		tab.label = source.label;
		const form = source.clip === undefined ? undefined : partForms(text)[index];
		return { chain: index, source, at: form?.form === 'clips' ? clipCycle(form.clips, source.clip, tab.from) : tab.from };
	}

	/** The cycles shown: chosen in the toolbar, else the string's own period (1 for drums). */
	private cyclesOf(tab: ClipTab, source: ClipSource): number {
		if (source.kind === 'drums') return 1;
		if (tab.cycles) return tab.cycles;
		const probe = readMelody(source, 1);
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

	/** Sends the model; `changed`: only when it differs from the last one sent (a bar of Follow). */
	private send(tab: ClipTab, changed = false): void {
		const text = lf(tab.document.getText());
		const found = this.find(tab, text);
		if (!found) {
			this.post(tab, { type: 'refused', reason: `${tab.label} is gone from the code` });
			return;
		}
		const model = this.model(tab, text, found);
		const key = JSON.stringify(model);
		if (changed && key === this.sent.get(tab)) return;
		this.sent.set(tab, key);
		this.post(tab, { type: 'model', model });
	}

	/** The drum parts of the song in the scene of the tab's clip (src/shared/drumScene.ts). */
	private scene(tab: ClipTab, text: string, chain: number, source: ClipSource): Pick<ClipModel, 'groups' | 'scene'> {
		const bar = sceneBar(partForms(text), drumChains(text), chain, source.clip, tab.scene);
		tab.scene = bar;
		return { groups: drumGroups(text, { chain, clip: source.clip }, bar), scene: bar };
	}

	private model(tab: ClipTab, text: string, { chain, source, at }: { chain: number; source: ClipSource; at: number }, withGroups = true): ClipModel {
		const chains = readChains(text);
		const span = 'error' in chains ? undefined : chains.chains[chain];
		const song = tab.document.uri.path.split('/').pop() ?? '';
		const built = buildClipModel({ song, text, source, span, from: tab.from, stringFrom: at, cycles: this.cyclesOf(tab, source), played: tab.played, rows: tab.rows, steps: tab.steps, follow: tab.follow, ...(withGroups && source.kind === 'drums' ? this.scene(tab, text, chain, source) : {}) });
		tab.rows = built.rows;
		return built.model;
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
