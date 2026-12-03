import * as vscode from 'vscode';
import { type AutoLane, autoWriteEdits, readAutoLanes, reduceForCode } from '../shared/autoCode';
import { type AutomationView, MAX_RATE, mergeTake, parseAutomation, type Point, SIMPLIFY, sliderKeys, songCycle, type TakeRun } from '../shared/automation';
import { type Edits, type MixerModel, readChains } from '../shared/chains';
import { type ClockSnapshot, parseArrangement } from '../shared/controls';
import { sortEdits } from '../shared/marks';
import { lf } from '../shared/sync';
import { applyEdits } from './textEdits';

/**
 * How far behind the scheduler's clock the ear is, in seconds. By reading the cyclist of @strudel/core 1.2.6:
 * `scheduler.now()` is the cycle of the scheduler's clock 0.05 s ago (`lastBegin + (t - lastTick - duration) * cps`,
 * duration 0.05), and a hap sounds 0.1 s (`latency`) after its place on that clock, so what is heard is 0.05 s behind
 * `now()`; plus about 0.03 s for the audio output, which is a guess. Not measured by ear.
 */
const HEARD = 0.08;

/** The clock of a take is followed this often, to see a jump. */
const TICK = 33;

/** A clock that moved more than this many cycles from where it should be was moved: a seek, a scene launch, the loop. */
const JUMP = 0.5;

/** A song's old automation file was offered for import once: its path is kept here so the offer is not made again. */
const OFFERED = 'strdltn.automation.offered';

/** A pause after typing before the lanes are read again, as the Faders view waits. */
const PAUSE = 300;

interface Take {
	/** The closed runs of each slider, in order. */
	runs: Map<string, TakeRun[]>;
	/** The run of each slider that is being recorded now. */
	open: Map<string, TakeRun>;
	/** The last value of each slider moved in this take: held into the next run after a jump. */
	last: Map<string, number>;
	/** Where the take was at the last tick, in song cycles. */
	at?: number;
	cps: number;
}

interface Song {
	clock?: ClockSnapshot;
	playing: boolean;
	take?: Take;
	/** Lanes being turned off by a hand, so a second move before the edit lands does not write again. */
	turning: Set<string>;
}

interface Read {
	version: number;
	text: string;
	model?: MixerModel;
	keys: string[];
	lanes: AutoLane[];
	length?: number;
}

export interface AutomationActions {
	/** Evaluates the song again where it plays, so a written curve is heard at once. */
	evaluate(document: vscode.TextDocument): void;
}

/**
 * Automation of sliders (DAW-9), kept in the song as `arrange()` curves in place of the slider (src/shared/autoCode.ts):
 * the engine plays them as any code. Record Automation arms; while a song plays, every move of a slider by hand (an
 * editor widget, a fader, a MIDI knob) is kept against the heard cycle, and when the song stops each slider moved is
 * written once as a curve over the cycles the take covered. A move by hand on a slider whose curve plays turns the curve
 * off (Live's override): the slider goes back, the curve waits in a comment, Re-enable writes it again. See "Automation"
 * in doc/ARCHITECTURE.md.
 */
export class Automation implements vscode.Disposable {
	armed = false;
	private readonly songs = new Map<string, Song>();
	private readonly reads = new Map<string, Read>();
	private timer?: ReturnType<typeof setInterval>;
	private readonly changed = new vscode.EventEmitter<vscode.Uri | undefined>();
	/** A lane, the arming, or a take changed: Music Controls and the Arrangement view draw again. */
	readonly onDidChange = this.changed.event;
	private writing: Promise<unknown> = Promise.resolve();
	/** What the views draw of each song's lanes, as last announced: an edit that leaves them as they were announces nothing. */
	private readonly announced = new Map<string, string>();
	/** The pause after typing, per song. */
	private readonly textTimers = new Map<string, ReturnType<typeof setTimeout>>();
	/** For the integration test. */
	overrides = 0;
	takes = 0;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: AutomationActions,
	) {
		context.subscriptions.push(
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (!event.document.uri.path.endsWith('.strudel') || !event.contentChanges.length) return;
				const document = event.document;
				const uri = document.uri.toString();
				clearTimeout(this.textTimers.get(uri));
				this.textTimers.set(uri, setTimeout(() => this.textChanged(document), PAUSE));
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				const uri = document.uri.toString();
				clearTimeout(this.textTimers.get(uri));
				this.textTimers.delete(uri);
				this.announced.delete(uri);
				this.reads.delete(uri);
			}),
		);
	}

	/** The text of a song changed: its lanes are announced only when what the views draw of them changed. */
	private textChanged(document: vscode.TextDocument): void {
		const uri = document.uri.toString();
		this.textTimers.delete(uri);
		if (document.isClosed) return;
		const drawn = JSON.stringify(this.lanesOf(this.read(document)));
		if (this.announced.get(uri) === drawn) return;
		this.announced.set(uri, drawn);
		this.changed.fire(document.uri);
	}

	dispose(): void {
		for (const timer of this.textTimers.values()) clearTimeout(timer);
		clearInterval(this.timer);
		this.changed.dispose();
	}

	private song(document: vscode.TextDocument): Song {
		const key = document.uri.toString();
		let song = this.songs.get(key);
		if (!song) {
			song = { playing: false, turning: new Set() };
			this.songs.set(key, song);
			void this.offerImport(document);
		}
		return song;
	}

	/** The song's sliders, their names and its lanes, read once per version of the text. */
	private read(document: vscode.TextDocument): Read {
		const uri = document.uri.toString();
		const cached = this.reads.get(uri);
		if (cached && cached.version === document.version) return cached;
		const text = lf(document.getText());
		const result = readChains(text);
		const model = 'error' in result ? cached?.model : result;
		const entry: Read = {
			version: document.version,
			text,
			model,
			keys: model ? sliderKeys(model) : [],
			lanes: 'error' in result ? (cached?.lanes ?? []) : readAutoLanes(text),
			length: parseArrangement(text).lengthCycles,
		};
		this.reads.set(uri, entry);
		return entry;
	}

	/** Writes edits made on the text as it is now, one undo step, one at a time. */
	private write(document: vscode.TextDocument, make: (read: Read) => Edits): Promise<boolean> {
		const next = this.writing.then(async () => {
			const read = this.read(document);
			const ok = await applyEdits(document, read.text, make(read));
			if (ok) this.actions.evaluate(document);
			this.changed.fire(document.uri);
			return ok;
		});
		this.writing = next.catch((error: unknown) => this.output.appendLine(`automation: write failed: ${(error as Error).message}`));
		return next;
	}

	/** Edits for several lanes at once, as one edit. */
	private lanesEdits(read: Read, lanes: { key: string; points: readonly Point[]; on: boolean }[]): Edits {
		const all: { from: number; to: number; insert: string }[] = [];
		for (const lane of lanes) {
			const result = autoWriteEdits(read.text, lane.key, lane.points, { on: lane.on, length: read.length });
			if ('refused' in result) {
				this.output.appendLine(`automation: ${lane.key}: ${result.refused}`);
				continue;
			}
			all.push(...result.edits);
		}
		const sorted = sortEdits(all);
		return sorted ? { edits: sorted } : { refused: 'Two automation lanes overlap in the code' };
	}

	// ---- what the engines say ---------------------------------------------------------------------------------------

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		this.song(document).clock = clock;
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		const song = this.song(document);
		if (song.playing === on) return;
		song.playing = on;
		if (!on) {
			song.clock = undefined;
			if (song.take) void this.finishTake(document, song);
		} else if (this.armed) this.startTake(song);
		this.schedule();
		this.changed.fire(document.uri);
	}

	/**
	 * A slider moved live. While the song plays, a slider whose curve plays is turned off (its curve goes into a comment,
	 * the slider comes back), and a move is recorded when armed.
	 */
	sliderLive(document: vscode.TextDocument, from: number, value: number): void {
		const song = this.songs.get(document.uri.toString());
		if (!song?.playing) return;
		const read = this.read(document);
		const index = read.model?.sliders.findIndex((s) => s.from === from) ?? -1;
		const key = read.keys[index];
		if (index < 0 || !key) return;
		const lane = read.lanes.find((l) => l.key === key);
		if (lane?.on && !song.turning.has(key)) {
			song.turning.add(key);
			if (!song.take) this.overrides++;
			this.output.appendLine(`automation: ${key} was moved by hand; its curve is off until re-enabled`);
			void this.write(document, (now) => this.lanesEdits(now, [{ key, points: now.lanes.find((l) => l.key === key)?.points ?? lane.points, on: false }])).finally(() => song.turning.delete(key));
		}
		const take = song.take;
		if (!take) return;
		const heard = this.heard(song, read.length);
		if (heard === undefined) return;
		let run = take.open.get(key);
		if (!run) take.open.set(key, (run = { from: heard, to: heard, points: [] }));
		run.points.push([heard, value]);
		run.to = Math.max(run.to, heard);
		take.last.set(key, value);
	}

	/** The song's cycle as heard now, from the engine's last clock. */
	private heard(song: Song, length: number | undefined): number | undefined {
		const clock = song.clock;
		if (!clock) return undefined;
		return songCycle(clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps - HEARD * clock.cps, length);
	}

	// ---- recording ----------------------------------------------------------------------------------------------------

	/** Record Automation: the button of Music Controls and `strdltn.automation.record`. */
	setArmed(on: boolean): void {
		if (this.armed === on) return;
		this.armed = on;
		for (const [uri, song] of this.songs) {
			if (on && song.playing) this.startTake(song);
			if (!on && song.take) {
				const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri);
				if (document) void this.finishTake(document, song);
				else song.take = undefined;
			}
		}
		this.output.appendLine(`automation: record ${on ? 'armed' : 'off'}`);
		this.schedule();
		this.changed.fire(undefined);
	}

	private startTake(song: Song): void {
		song.take = { runs: new Map(), open: new Map(), last: new Map(), cps: song.clock?.cps ?? 0.5 };
	}

	/** Closes every open run at the jump and opens one where the clock went, holding the slider's last value. */
	private jump(take: Take, to: number): void {
		for (const [key, run] of take.open) {
			const runs = take.runs.get(key) ?? [];
			runs.push(run);
			take.runs.set(key, runs);
			const last = take.last.get(key);
			take.open.set(key, { from: to, to, points: last === undefined ? [] : [[to, last]] });
		}
	}

	/** The take goes into the song: each slider moved, merged into its curve when it has one, written as one edit. */
	private async finishTake(document: vscode.TextDocument, song: Song): Promise<void> {
		const take = song.take;
		if (!take) return;
		song.take = undefined;
		for (const [key, run] of take.open) take.runs.set(key, [...(take.runs.get(key) ?? []), run]);
		const written: string[] = [];
		await this.write(document, (read) => {
			const lanes: { key: string; points: Point[]; on: boolean }[] = [];
			for (const [key, runs] of take.runs) {
				const slider = read.model?.sliders[read.keys.indexOf(key)];
				const range = slider ? Math.abs(slider.max - slider.min) || 1 : 1;
				const before = read.lanes.find((l) => l.key === key)?.points ?? [];
				const merged = mergeTake(before, runs, { minGap: take.cps / MAX_RATE, tolerance: SIMPLIFY * range });
				const points = reduceForCode(merged, range, read.length);
				if (!points.length) continue;
				lanes.push({ key, points, on: true });
				written.push(`${key} (${runs.reduce((n, r) => n + r.points.length, 0)} moves -> ${points.length} points)`);
			}
			return this.lanesEdits(read, lanes);
		});
		if (written.length) {
			this.takes++;
			this.output.appendLine(`automation: ${vscode.workspace.asRelativePath(document.uri)}: recorded ${written.join(', ')}`);
		}
	}

	private schedule(): void {
		const wanted = [...this.songs.values()].some((song) => song.take && song.playing);
		if (wanted && !this.timer) this.timer = setInterval(() => this.tick(), TICK);
		if (!wanted && this.timer) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}

	/** Follows the clock of each take, to cut its runs where the clock jumps (a seek, a scene launch, the loop). */
	private tick(): void {
		for (const [uri, song] of this.songs) {
			const take = song.take;
			const clock = song.clock;
			if (!take || !song.playing || !clock) continue;
			const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri);
			if (!document) continue;
			take.cps = clock.cps;
			const heard = this.heard(song, this.read(document).length)!;
			if (take.at !== undefined && (heard < take.at - 0.05 || heard > take.at + JUMP)) this.jump(take, heard);
			take.at = heard;
			for (const run of take.open.values()) run.to = Math.max(run.to, heard);
		}
	}

	// ---- the view's edits ---------------------------------------------------------------------------------------------

	/** A lane edited in the Arrangement view: its points as they are after the gesture. No points: the slider goes back. */
	async setPoints(document: vscode.TextDocument, key: string, points: Point[]): Promise<void> {
		await this.write(document, (read) => this.lanesEdits(read, [{ key, points, on: read.lanes.find((l) => l.key === key)?.on ?? true }]));
	}

	/** The LED of a lane. */
	async setOn(document: vscode.TextDocument, key: string, on: boolean): Promise<void> {
		await this.write(document, (read) => {
			const lane = read.lanes.find((l) => l.key === key);
			return lane && lane.on !== on ? this.lanesEdits(read, [{ key, points: lane.points, on }]) : { edits: [] };
		});
	}

	/** Re-enable Automation: every curve of the song on again, one edit. */
	async reenable(document: vscode.TextDocument): Promise<void> {
		await this.write(document, (read) => this.lanesEdits(read, read.lanes.filter((l) => !l.on).map((l) => ({ key: l.key, points: l.points, on: true }))));
	}

	/** What the Arrangement view and Music Controls show for a song. */
	view(document: vscode.TextDocument): AutomationView {
		const song = this.song(document);
		const lanes = this.lanesOf(this.read(document));
		return { lanes, armed: this.armed, recording: this.armed && song.playing, overridden: lanes.some((lane) => !lane.on) };
	}

	/** The lanes as the views draw them, each in its part's color. */
	private lanesOf(read: Read): AutomationView['lanes'] {
		return read.lanes.map((lane) => {
			const color = lane.chain === undefined ? undefined : read.model?.chains[lane.chain]?.color;
			return { key: lane.key, points: lane.points, on: lane.on, min: lane.min, max: lane.max, ...(color ? { color } : {}), ...(lane.chain === undefined ? {} : { chain: lane.chain }) };
		});
	}

	// ---- the old file -------------------------------------------------------------------------------------------------

	/**
	 * A song recorded with an older build has its lanes in `<song>.arrangement.json`. They are offered once as an import
	 * into the song; the file is then left alone.
	 */
	private async offerImport(document: vscode.TextDocument): Promise<void> {
		const uri = document.uri.with({ path: document.uri.path.replace(/\.strudel$/i, '.arrangement.json') });
		const offered = this.context.workspaceState.get<string[]>(OFFERED, []);
		if (uri.path === document.uri.path || offered.includes(uri.toString())) return;
		let text: string;
		try {
			text = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
		} catch {
			// No old file: nothing to offer.
			return;
		}
		const { file, problems } = parseAutomation(text);
		const lanes = Object.entries(file.lanes).filter(([, lane]) => lane.points.length);
		if (problems.length) this.output.appendLine(`automation: ${vscode.workspace.asRelativePath(uri)}: ${problems.join('; ')}`);
		if (!lanes.length) return;
		await this.context.workspaceState.update(OFFERED, [...offered, uri.toString()]);
		const name = uri.path.split('/').pop();
		const answer = await vscode.window.showInformationMessage(
			`${name} holds automation of ${lanes.length} slider(s) recorded by an older strdltn. Write it into the song, where it now lives?`,
			'Import',
			'Not now',
		);
		if (answer !== 'Import') return;
		await this.write(document, (read) => this.lanesEdits(read, lanes.filter(([key]) => read.keys.includes(key)).map(([key, lane]) => ({ key, points: lane.points, on: lane.on }))));
		void vscode.window.showInformationMessage(`The automation is in the song now. ${name} is no longer read and can be deleted.`);
	}

	/** For the integration test: the lanes with their point counts, the view as the Arrangement gets it, and the counts. */
	current(document: vscode.TextDocument): {
		lanes: { key: string; points: number; on: boolean }[];
		view: AutomationView;
		overrides: number;
		takes: number;
		recording: boolean;
		code: string[];
	} {
		const song = this.song(document);
		const view = this.view(document);
		return {
			lanes: view.lanes.map((lane) => ({ key: lane.key, points: lane.points.length, on: lane.on })),
			view,
			overrides: this.overrides,
			takes: this.takes,
			recording: !!song.take,
			code: lf(document.getText())
				.split('\n')
				.filter((line) => line.includes('/*auto ')),
		};
	}

	/** Waits for every write to land. For the integration test. */
	async settled(): Promise<void> {
		await this.writing;
	}
}
