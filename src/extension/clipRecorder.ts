// The recording into the open clip editor: armed, a bar of count-in, then the clip's length, from a MIDI input or the
// keys of the computer; what was heard is written into the clip at the end. See "Recording into a clip" in
// doc/ARCHITECTURE.md.
import type { Log } from '#host';
import type { ClipSource } from '../shared/clip';
import type { FromClip, RecordView, ToClip } from '../shared/clipView';
import { KEY_VELOCITY, mergeNotes, midiToDegree, quantizeTakes, recordDrums, recordedVelocity, recordStart, type Take, takeRow } from '../shared/midiRecord';
import { readPads } from '../shared/padMap';
import { readMelody, readScale, type RollNote } from '../shared/pianoroll';
import type { Drums } from '../shared/steps';
import type { ClipActions } from './clips';
import { type ClipTab, RECORD_LATENCY, type Recording } from './clipTab';

const PHASES: Record<RecordView['phase'], string> = { off: 'off', waiting: 'armed', countIn: 'count-in', recording: 'recording' };

/** What the recorder needs of the clip editors. */
export interface RecorderHost {
	readonly output: Log;
	readonly actions: Pick<ClipActions, 'isPlaying' | 'play' | 'midi' | 'machine'>;
	tabs(): Iterable<ClipTab>;
	/** The tab's part in the text now, and the cycle of its string that plays at the first bar shown. */
	find(tab: ClipTab, text: string): { chain: number; source: ClipSource; at: number } | undefined;
	cyclesOf(tab: ClipTab, source: ClipSource): number;
	/** The drums the tab shows now. */
	drums(tab: ClipTab): Drums | undefined;
	/** Writes an edit after the writes before it. */
	write(tab: ClipTab, message: Extract<FromClip, { type: 'notes' | 'drums' }>): Promise<unknown>;
	post(tab: ClipTab, message: ToClip): void;
	/** The tab was armed from a part's A button, with no editor: no computer keyboard to play on. */
	headless(tab: ClipTab): boolean;
	/** The tab armed now, or none: the engine plays its input through the part while it is armed. */
	armed(tab: ClipTab | undefined): void;
}

export class ClipRecorder {
	constructor(private readonly host: RecorderHost) {}

	/** The MIDI inputs of the machine changed: Music Controls lists them. */
	setInputs(inputs: string[]): void {
		this.host.actions.machine.setInputs(inputs);
	}

	/** Overdub or the input changed in Music Controls: a recording armed now takes the new one. */
	followSettings(): void {
		const { overdub } = this.host.actions.machine;
		for (const tab of this.host.tabs()) {
			const rec = tab.recording;
			const input = this.inputOf(tab);
			if (rec && rec.input !== input && input !== 'keys') void this.host.actions.midi.listenInputs(input);
			if (rec) Object.assign(rec, { overdub: overdub.on, input });
			this.sendRecord(tab);
		}
	}

	/** REC IN of Music Controls; a tab with no editor has no keys to play, so the computer keyboard is every MIDI input. */
	private inputOf(tab: ClipTab): string {
		const input = this.host.actions.machine.recordInput.value;
		return input === 'keys' && this.host.headless(tab) ? 'all' : input;
	}

	/**
	 * A message from a MIDI input, from a port or injected by the test API (the same path through the MIDI bridge): a
	 * note on or off for every recording that takes this input. Any channel.
	 */
	midiIn(port: string, bytes: number[], at: number): void {
		const kind = (bytes[0] ?? 0) & 0xf0;
		if (kind !== 0x90 && kind !== 0x80) return;
		const on = kind === 0x90 && (bytes[2] ?? 0) > 0;
		for (const tab of this.host.tabs()) {
			const rec = tab.recording;
			if (!rec || rec.input === 'keys' || (rec.input !== 'all' && rec.input !== port)) continue;
			this.take(tab, bytes[1] ?? 0, on ? (bytes[2] ?? 0) : 0, on, at);
		}
	}

	/** The song's cycle as heard at `at` (epoch ms), from the engine's last clock; undefined while the song does not play. */
	private heard(tab: ClipTab, at: number): number | undefined {
		const clock = tab.clock;
		if (!clock || !this.host.actions.isPlaying(tab.document)) return undefined;
		return clock.cycle + ((at - clock.at) / 1000) * clock.cps - RECORD_LATENCY * clock.cps;
	}

	async arm(tab: ClipTab, message: Extract<FromClip, { type: 'record' }>): Promise<void> {
		if (!message.on) {
			if (tab.recording?.phase === 'recording') return this.finishRecording(tab);
			if (tab.recording) tab.result = 'recording cancelled';
			this.stopRecording(tab);
			return this.sendRecord(tab);
		}
		if (tab.recording) return;
		const input = this.inputOf(tab);
		tab.result = undefined;
		const rec: Recording = { overdub: this.host.actions.machine.overdub.on, input, snap: Math.max(1, Math.round(message.snap)), phase: 'waiting', takes: [], held: new Map(), timer: setInterval(() => this.tick(tab), 50) };
		tab.recording = rec;
		this.sendRecord(tab);
		if (input !== 'keys') {
			const inputs = await this.host.actions.midi.listenInputs(input);
			if (inputs) this.setInputs(inputs);
		}
		// Opening the inputs can take seconds: a take called off or closed meanwhile must not start the song.
		if (tab.recording !== rec) return;
		if (!this.host.actions.isPlaying(tab.document)) this.host.actions.play(tab.document);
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
			this.host.output.line(`clip: ${tab.label}: count-in from cycle ${countIn}, recording from ${start} to ${rec.end}`);
		}
		rec.phase = now < rec.countIn! ? 'waiting' : now < rec.start ? 'countIn' : 'recording';
		if (now >= rec.end!) return void this.finishRecording(tab);
		const view = this.recordView(tab);
		const key = JSON.stringify({ ...view, now: undefined, progress: view.progress === undefined ? undefined : Math.round(view.progress * 64) });
		if (key !== rec.last) {
			rec.last = key;
			this.host.post(tab, { type: 'record', view });
			this.showArmed();
		}
	}

	/** The cycles a recording takes: the clip's length, one cycle for drums. */
	private recordCycles(tab: ClipTab): number {
		const found = this.host.find(tab, tab.document.text);
		return found ? this.host.cyclesOf(tab, found.source) : 1;
	}

	/** A note on or off, from a MIDI input or a key of the tab. A second note on of a held pitch ends the first. */
	take(tab: ClipTab, pitch: number, velocity: number, on: boolean, at: number): void {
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

	/** A pad tapped in a view while the tab is armed: a hit of its sound. */
	tap(tab: ClipTab, sound: string, at: number): void {
		const on = this.heard(tab, at);
		if (on === undefined) return;
		tab.recording?.takes.push({ on, off: on, pitch: -1, velocity: KEY_VELOCITY, sound });
		this.tick(tab);
	}

	/** The recorded notes on the clip's grid, in the rows of the piano roll (degrees under a scale). */
	private recordedNotes(tab: ClipTab, end: number): RollNote[] | { error: string } {
		const rec = tab.recording;
		const found = this.host.find(tab, tab.document.text);
		if (!rec || !found || rec.start === undefined) return [];
		const cycles = this.host.cyclesOf(tab, found.source);
		return this.inRows(found.source, quantizeTakes(rec.takes, { from: tab.from, cycles, snap: rec.snap, start: rec.start, end: Math.max(rec.start, end) }));
	}

	/** Notes as the part writes them: degrees under a scale, else as they are. */
	private inRows(source: ClipSource, notes: RollNote[]): RollNote[] | { error: string } {
		if (source.call !== 'n') return notes;
		// superdough 1.3.0 plays a synth from `note` or `freq` only, so `n` without a scale is a sample number.
		if (!source.scale) return { error: '`n(...)` without `.scale(...)` holds no pitch, so a recording is not written: use `note(...)` or add a scale' };
		const scale = readScale(source.scale);
		if (!scale || source.scalePattern) return { error: `the scale "${source.scale}" is not one we can name, so the notes cannot be written as degrees` };
		return notes.map((n) => ({ ...n, pitch: midiToDegree(n.pitch, scale) }));
	}

	recordView(tab: ClipTab): RecordView {
		const rec = tab.recording;
		const base: RecordView = { phase: 'off', overdub: this.host.actions.machine.overdub.on, notes: [], hits: [], octave: tab.octave, ...(tab.result ? { result: tab.result } : {}) };
		if (!rec) return base;
		const view: RecordView = { ...base, phase: rec.phase, overdub: rec.overdub };
		const now = this.heard(tab, Date.now());
		if (rec.start === undefined || rec.end === undefined || now === undefined) return view;
		view.now = Math.round(now * 1000) / 1000;
		view.start = rec.start;
		view.end = rec.end;
		if (rec.phase !== 'recording') view.beats = Math.max(1, Math.ceil((rec.start - now) * 4 - 1e-9));
		else view.progress = Math.max(0, Math.min(1, (now - rec.start) / (rec.end - rec.start)));
		const found = this.host.find(tab, tab.document.text);
		if (found?.source.kind === 'drums') {
			const drums = this.host.drums(tab);
			const sounds = drums?.rows.map((r) => r.sound) ?? [];
			const steps = drums?.steps ?? 16;
			const pads = readPads(tab.document.text, found.chain);
			for (const take of rec.takes) {
				const row = takeRow(take, sounds, pads);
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

	/** Ends the take without writing it, and Music Controls stops showing it armed. */
	stopRecording(tab: ClipTab): void {
		if (!tab.recording) return;
		clearInterval(tab.recording.timer);
		tab.recording = undefined;
		this.showArmed();
	}

	/** The song stopped before the take started: it stays armed and waits for the next play, with a new count-in. */
	waitAgain(tab: ClipTab): void {
		if (!tab.recording) return;
		Object.assign(tab.recording, { phase: 'waiting', countIn: undefined, start: undefined, end: undefined, takes: [], last: undefined });
		this.sendRecord(tab);
	}

	/** The end of a recording (its length, the Record button, the song stopped): what was heard goes into the line. */
	async finishRecording(tab: ClipTab): Promise<void> {
		const rec = tab.recording;
		if (!rec) return;
		this.stopRecording(tab);
		const now = this.heard(tab, Date.now()) ?? rec.end ?? 0;
		const end = Math.min(rec.end ?? 0, now);
		const found = this.host.find(tab, tab.document.text);
		let message: Extract<FromClip, { type: 'notes' | 'drums' }> | undefined;
		let result = 'nothing heard';
		if (rec.start === undefined || end <= rec.start - 0.5 / rec.snap) result = 'stopped before the recording started';
		else if (found?.source.kind === 'drums') {
			const drums = this.host.drums(tab);
			if (drums) {
				const pads = readPads(tab.document.text, found.chain);
				const next = recordDrums(drums, rec.takes, { from: tab.from, start: rec.start, end }, rec.overdub, pads);
				const hits = rec.takes.filter((take) => take.sound !== undefined || takeRow(take, drums.rows.map((r) => r.sound), pads) !== undefined).length;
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
				message = this.melodyWith(tab, found, recorded, rec.overdub);
				result = `${recorded.length} note${recorded.length === 1 ? '' : 's'} written${rec.overdub ? ' (overdub)' : ''}`;
			}
		}
		tab.result = result;
		this.host.output.line(`clip: ${tab.label}: recording ended: ${result}`);
		if (message) {
			await this.host.write(tab, message);
			if (tab.refused) tab.result = `not written: ${tab.refused}`;
		}
		this.sendRecord(tab);
	}

	/** The clip with notes that were played. */
	private melodyWith(tab: ClipTab, { source, at }: { source: ClipSource; at: number }, played: RollNote[], overdub: boolean): Extract<FromClip, { type: 'notes' }> {
		const melody = readMelody(source, this.host.cyclesOf(tab, source), at);
		const notes = mergeNotes('error' in melody ? [] : melody.notes, played, overdub);
		const velocity = !('error' in melody) && melody.velocityWritable && recordedVelocity(overdub ? notes : played, source.velocity?.kind === 'string');
		return { type: 'notes', notes, velocity };
	}

	/** Notes played with no take armed go into the clip, beside what is there. Gives back why they did not. */
	async addPlayed(tab: ClipTab, notes: RollNote[]): Promise<string | undefined> {
		const found = this.host.find(tab, tab.document.text);
		if (!found) return 'the part is gone from the code';
		const played = this.inRows(found.source, notes);
		if (!Array.isArray(played)) return played.error;
		await this.host.write(tab, this.melodyWith(tab, found, played, true));
		return tab.refused;
	}

	/** The notes of the clip and the row `pitch` has in them, or why they cannot be read. */
	notesOf(tab: ClipTab, pitch: number): { notes: RollNote[]; pitch: number; cycles: number; source: ClipSource; writable: boolean } | { error: string } {
		const found = this.host.find(tab, tab.document.text);
		if (!found) return { error: 'the part is gone from the code' };
		const cycles = this.host.cyclesOf(tab, found.source);
		const melody = readMelody(found.source, cycles, found.at);
		if ('error' in melody) return melody;
		const row = this.inRows(found.source, [{ start: 0, length: 1, pitch, velocity: 1, chance: 1 }]);
		if (!Array.isArray(row)) return row;
		return { notes: melody.notes, pitch: row[0]?.pitch ?? pitch, cycles, source: found.source, writable: melody.velocityWritable };
	}

	/** The notes of the clip after `change`, as the piano roll would write them. Gives back why they were not. */
	async changeNotes(tab: ClipTab, pitch: number, change: (notes: RollNote[], row: number) => RollNote[]): Promise<string | undefined> {
		const now = this.notesOf(tab, pitch);
		if ('error' in now) return now.error;
		const notes = change(now.notes, now.pitch);
		await this.host.write(tab, { type: 'notes', notes, velocity: now.writable && recordedVelocity(notes, now.source.velocity?.kind === 'string') });
		return tab.refused;
	}

	sendRecord(tab: ClipTab): void {
		this.host.post(tab, { type: 'record', view: this.recordView(tab) });
		this.showArmed();
	}

	/** Music Controls shows the clip armed and how far it is; the A buttons of the part light; the engine plays its input. */
	private showArmed(): void {
		const tab = [...this.host.tabs()].find((t) => t.recording);
		const phase = tab?.recording?.phase;
		const found = tab && phase ? this.host.find(tab, tab.document.text) : undefined;
		const part = tab && phase && phase !== 'off' && found ? { uri: tab.document.key, chain: found.chain, phase } : undefined;
		this.host.actions.machine.setArmed(tab && phase ? `${tab.label}: ${PHASES[phase]}` : undefined, part);
		this.host.armed(tab);
	}
}
