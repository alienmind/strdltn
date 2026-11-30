import * as vscode from 'vscode';
import {
	type AutomationFile,
	type AutomationView,
	automationPath,
	cleanPoints,
	emptyAutomation,
	MAX_RATE,
	mergeTake,
	parseAutomation,
	type Point,
	serializeAutomation,
	SIMPLIFY,
	sliderKeys,
	sliderValue,
	songCycle,
	type TakeRun,
	valueAt,
} from '../shared/automation';
import { type MixerModel, readChains } from '../shared/chains';
import { type ClockSnapshot, parseArrangement } from '../shared/controls';
import { lf } from '../shared/sync';

/**
 * How far behind the scheduler's clock the ear is, in seconds. By reading the cyclist of @strudel/core 1.2.6:
 * `scheduler.now()` is the cycle of the scheduler's clock 0.05 s ago (`lastBegin + (t - lastTick - duration) * cps`,
 * duration 0.05), and a hap sounds 0.1 s (`latency`) after its place on that clock, so what is heard is 0.05 s behind
 * `now()`; plus about 0.03 s for the audio output, which is a guess. Not measured by ear.
 */
const HEARD = 0.08;

/**
 * How far ahead of the scheduler's clock playback sets a value, in seconds. A slider is read when the scheduler
 * queries (`ref(() => sliderValues[id])`), and it queries every 0.1 s up to 0.2 s ahead of the audio clock, in slices
 * of 0.05 s: a cycle is queried at the earliest when `now()` is 0.25 s before it. Plus about 0.02 s for the message
 * from the host to the page. By reading the cyclist, not measured by ear; the integration test measures what arrives
 * (`echoes`, the page's `scheduler.now()` when the value came).
 */
const LEAD = 0.27;

/** Playback moves a slider about 30 times a second. */
const TICK = 33;

/** A clock that moved more than this many cycles from where it should be was moved: a seek, a scene launch, the loop. */
const JUMP = 0.5;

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
	uri: vscode.Uri;
	file: AutomationFile;
	/** The file's text as we read or wrote it last, so a write of the same is skipped and a change from outside is seen. */
	text?: string;
	problem?: string;
	loaded?: Promise<void>;
	clock?: ClockSnapshot;
	playing: boolean;
	take?: Take;
	/** What playback sent last per slider, to send only changes; and the last few sends, to match their echoes. */
	sent: Map<string, { value: number; target: number; at: number }[]>;
	writing: Promise<void>;
}

export interface AutomationActions {
	/** Moves a slider through the engine of the song, as automation (no write of the code). False when no engine has it. */
	moveSlider(document: vscode.TextDocument, index: number, from: number, value: string): boolean;
	isPlaying(document: vscode.TextDocument): boolean;
}

/** An echo of a value playback sent, as the engine reports it. For the integration test and the measurement of the lead. */
export interface AutomationEcho {
	key: string;
	value: number;
	/** The song cycle the value was meant for. */
	target: number;
	/** `valueAt` of the lane at `target`, held to the slider's range and step. */
	expected: number;
	/** The page's `scheduler.now()` when the value arrived, in song cycles. */
	engine?: number;
	/** How far ahead of the engine's clock it arrived, in ms. LEAD minus the time on the way. */
	leadMs?: number;
}

/**
 * Automation of sliders (DAW-9): Record Automation arms; while a song plays, every move of a slider by hand (an editor
 * widget, a fader of the Faders view, a MIDI knob) is kept against the heard cycle and goes into the slider's lane over
 * the cycles the take covered. While a song plays, each lane that is on moves its slider along the curve. A move by hand
 * while a lane plays turns that lane off until it is re-enabled. The lanes live in `<song>.arrangement.json`. See
 * "Automation" in doc/ARCHITECTURE.md.
 */
export class Automation implements vscode.Disposable {
	armed = false;
	private readonly songs = new Map<string, Song>();
	private timer?: ReturnType<typeof setInterval>;
	private readonly models = new Map<string, { version: number; model?: MixerModel; keys: string[]; length?: number }>();
	private readonly changed = new vscode.EventEmitter<vscode.Uri | undefined>();
	/** A lane, the arming, or a take changed: Music Controls and the Arrangement view draw again. */
	readonly onDidChange = this.changed.event;
	private readonly watcher: vscode.FileSystemWatcher;
	/** For the integration test. */
	readonly echoes: AutomationEcho[] = [];
	overrides = 0;
	takes = 0;

	constructor(
		private readonly output: vscode.OutputChannel,
		private readonly actions: AutomationActions,
	) {
		this.watcher = vscode.workspace.createFileSystemWatcher('**/*.arrangement.json');
		const reload = (uri: vscode.Uri) => {
			const song = [...this.songs.values()].find((s) => s.uri.toString() === uri.toString());
			if (song) void this.read(song).then(() => this.changed.fire(this.songUri(song)));
		};
		this.watcher.onDidChange(reload);
		this.watcher.onDidCreate(reload);
		this.watcher.onDidDelete(reload);
	}

	dispose(): void {
		clearInterval(this.timer);
		this.watcher.dispose();
		this.changed.dispose();
	}

	// ---- the song's file --------------------------------------------------------------------------------------------

	private songUri(song: Song): vscode.Uri {
		return song.uri.with({ path: song.uri.path.replace(/\.arrangement\.json$/, '.strudel') });
	}

	/** The automation of a song, read from its file once. */
	private song(document: vscode.TextDocument): Song {
		const key = document.uri.toString();
		let song = this.songs.get(key);
		if (!song) {
			song = { uri: document.uri.with({ path: automationPath(document.uri.path) }), file: emptyAutomation(), playing: false, sent: new Map(), writing: Promise.resolve() };
			this.songs.set(key, song);
			song.loaded = this.read(song).then(() => this.changed.fire(document.uri));
		}
		return song;
	}

	private async read(song: Song): Promise<void> {
		let text: string | undefined;
		try {
			text = new TextDecoder().decode(await vscode.workspace.fs.readFile(song.uri));
		} catch {
			text = undefined;
		}
		if (text !== undefined && text === song.text) return;
		song.text = text;
		if (text === undefined) {
			song.file = emptyAutomation();
			song.problem = undefined;
			return;
		}
		const { file, problems } = parseAutomation(text);
		song.file = file;
		song.problem = problems.length ? problems.join('; ') : undefined;
		if (problems.length) this.output.appendLine(`automation: ${vscode.workspace.asRelativePath(song.uri)}: ${song.problem}`);
	}

	/** Writes the file when its text changed. One write at a time per song. A song without lanes gets no file. */
	private save(song: Song): Promise<void> {
		song.writing = song.writing.then(async () => {
			const lanes = Object.values(song.file.lanes).filter((lane) => lane.points.length);
			const text = serializeAutomation(song.file);
			if (text === song.text || (!lanes.length && song.text === undefined)) return;
			try {
				await vscode.workspace.fs.writeFile(song.uri, new TextEncoder().encode(text));
				song.text = text;
			} catch (error) {
				void vscode.window.showErrorMessage(`strdltn: could not write ${vscode.workspace.asRelativePath(song.uri)}: ${(error as Error).message}`);
			}
		});
		return song.writing;
	}

	/** The song's sliders and their names, read once per version of the text. */
	private model(document: vscode.TextDocument): { model?: MixerModel; keys: string[]; length?: number } {
		const uri = document.uri.toString();
		const cached = this.models.get(uri);
		if (cached && cached.version === document.version) return cached;
		const text = lf(document.getText());
		const result = readChains(text);
		const model = 'error' in result ? cached?.model : result;
		const keys = model ? sliderKeys(model) : [];
		const length = parseArrangement(text).lengthCycles;
		const entry = { version: document.version, model, keys, length };
		this.models.set(uri, entry);
		return entry;
	}

	// ---- what the engines say ---------------------------------------------------------------------------------------

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		const song = this.song(document);
		song.clock = clock;
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		const song = this.song(document);
		if (song.playing === on) return;
		song.playing = on;
		if (!on) {
			song.clock = undefined;
			song.sent.clear();
			if (song.take) void this.finishTake(document, song);
		} else if (this.armed) this.startTake(song);
		this.schedule();
		this.changed.fire(document.uri);
	}

	/**
	 * A slider moved live. An echo of playback is kept for the test; a move by hand is recorded when armed, and turns a
	 * playing lane off when not.
	 */
	sliderLive(document: vscode.TextDocument, from: number, value: number, echo?: { auto?: boolean; cycle?: number }): void {
		const song = this.songs.get(document.uri.toString());
		if (!song) return;
		const { model, keys, length } = this.model(document);
		const index = model?.sliders.findIndex((s) => s.from === from) ?? -1;
		const key = keys[index];
		if (!model || index < 0 || !key) return;
		if (echo?.auto) return this.echo(song, model, key, index, value, echo.cycle, length);
		if (!song.playing) return;
		const take = song.take;
		if (take) {
			const heard = this.heard(song, length);
			if (heard === undefined) return;
			let run = take.open.get(key);
			if (!run) take.open.set(key, (run = { from: heard, to: heard, points: [] }));
			run.points.push([heard, value]);
			run.to = Math.max(run.to, heard);
			take.last.set(key, value);
			return;
		}
		const lane = song.file.lanes[key];
		if (lane?.on && lane.points.length) {
			lane.on = false;
			this.overrides++;
			this.output.appendLine(`automation: ${key} was moved by hand; its lane is off until re-enabled`);
			void this.save(song);
			this.changed.fire(document.uri);
		}
	}

	private echo(song: Song, model: MixerModel, key: string, index: number, value: number, engine: number | undefined, length: number | undefined): void {
		const sent = song.sent.get(key)?.findLast((s) => s.value === value);
		if (!sent) return;
		const lane = song.file.lanes[key];
		const slider = model.sliders[index];
		const expected = lane ? sliderValue(valueAt(lane.points, sent.target) ?? value, slider) : value;
		const cps = song.clock?.cps ?? 0.5;
		let ahead: number | undefined;
		if (engine !== undefined) {
			const at = songCycle(engine, length);
			ahead = sent.target - at;
			// Across the loop of arrange(): the target is at the start of the song, the engine at its end.
			if (length && ahead < -length / 2) ahead += length;
		}
		this.echoes.push({
			key,
			value,
			target: sent.target,
			expected,
			...(engine !== undefined ? { engine: Math.round(songCycle(engine, length) * 1e4) / 1e4, leadMs: Math.round(((ahead ?? 0) / cps) * 1000) } : {}),
		});
		if (this.echoes.length > 400) this.echoes.shift();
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

	private async finishTake(document: vscode.TextDocument, song: Song): Promise<void> {
		const take = song.take;
		if (!take) return;
		song.take = undefined;
		await song.loaded;
		const { model, keys } = this.model(document);
		const written: string[] = [];
		for (const [key, run] of take.open) {
			const runs = take.runs.get(key) ?? [];
			runs.push(run);
			take.runs.set(key, runs);
		}
		for (const [key, runs] of take.runs) {
			const index = keys.indexOf(key);
			const slider = model?.sliders[index];
			const range = slider ? Math.abs(slider.max - slider.min) || 1 : 1;
			const before = song.file.lanes[key]?.points ?? [];
			const points = mergeTake(before, runs, { minGap: take.cps / MAX_RATE, tolerance: SIMPLIFY * range });
			if (!points.length) continue;
			song.file.lanes[key] = { points, on: true };
			written.push(`${key} (${runs.reduce((n, r) => n + r.points.length, 0)} moves -> ${points.length} points)`);
		}
		if (written.length) {
			this.takes++;
			this.output.appendLine(`automation: ${vscode.workspace.asRelativePath(document.uri)}: recorded ${written.join(', ')}`);
			await this.save(song);
		}
		this.changed.fire(document.uri);
	}

	// ---- playback -----------------------------------------------------------------------------------------------------

	private schedule(): void {
		const wanted = [...this.songs.values()].some((song) => song.playing);
		if (wanted && !this.timer) this.timer = setInterval(() => this.tick(), TICK);
		if (!wanted && this.timer) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}

	private tick(): void {
		for (const [uri, song] of this.songs) {
			if (!song.playing || !song.clock) continue;
			const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri);
			if (!document) continue;
			const { model, keys, length } = this.model(document);
			const clock = song.clock;
			const now = clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps;
			const take = song.take;
			if (take) {
				take.cps = clock.cps;
				const heard = songCycle(now - HEARD * clock.cps, length);
				if (take.at !== undefined && (heard < take.at - 0.05 || heard > take.at + JUMP)) this.jump(take, heard);
				take.at = heard;
				for (const run of take.open.values()) run.to = Math.max(run.to, heard);
			}
			if (!model) continue;
			const target = songCycle(now + LEAD * clock.cps, length);
			for (const [key, lane] of Object.entries(song.file.lanes)) {
				// A slider moved in this take is in the hand, not in the lane.
				if (!lane.on || !lane.points.length || take?.open.has(key)) continue;
				const index = keys.indexOf(key);
				const slider = model.sliders[index];
				if (!slider) continue;
				const value = sliderValue(valueAt(lane.points, target)!, slider);
				const sent = song.sent.get(key) ?? [];
				if (sent.at(-1)?.value === value) continue;
				if (!this.actions.moveSlider(document, index, slider.from, String(value))) continue;
				sent.push({ value, target: Math.round(target * 1e4) / 1e4, at: Date.now() });
				if (sent.length > 8) sent.shift();
				song.sent.set(key, sent);
			}
		}
	}

	// ---- the view's edits ---------------------------------------------------------------------------------------------

	/** A lane edited in the Arrangement view: its points as they are after the gesture. An empty lane is taken out. */
	async setPoints(document: vscode.TextDocument, key: string, points: Point[]): Promise<void> {
		const song = this.song(document);
		await song.loaded;
		const clean = cleanPoints(points);
		if (!clean.length) delete song.file.lanes[key];
		else song.file.lanes[key] = { points: clean, on: song.file.lanes[key]?.on ?? true };
		song.sent.delete(key);
		await this.save(song);
		this.changed.fire(document.uri);
	}

	/** The LED of a lane. */
	async setOn(document: vscode.TextDocument, key: string, on: boolean): Promise<void> {
		const song = this.song(document);
		await song.loaded;
		const lane = song.file.lanes[key];
		if (!lane || lane.on === on) return;
		lane.on = on;
		song.sent.delete(key);
		await this.save(song);
		this.changed.fire(document.uri);
	}

	/** Re-enable Automation: every lane of the song on again. */
	async reenable(document: vscode.TextDocument): Promise<void> {
		const song = this.song(document);
		await song.loaded;
		const off = Object.values(song.file.lanes).filter((lane) => !lane.on);
		if (!off.length) return;
		for (const lane of off) lane.on = true;
		song.sent.clear();
		await this.save(song);
		this.changed.fire(document.uri);
	}

	/** What the Arrangement view and Music Controls show for a song. */
	view(document: vscode.TextDocument): AutomationView {
		const song = this.song(document);
		const { model, keys } = this.model(document);
		const lanes = Object.keys(song.file.lanes)
			.sort()
			.map((key) => {
				const lane = song.file.lanes[key];
				const index = keys.indexOf(key);
				const slider = model?.sliders[index];
				const values = lane.points.map((p) => p[1]);
				const chain = slider?.chains.length ? model?.chains[slider.chains[0]] : undefined;
				return {
					key,
					points: lane.points,
					on: lane.on,
					min: slider ? slider.min : Math.min(0, ...values),
					max: slider ? slider.max : Math.max(1, ...values),
					...(chain?.color ? { color: chain.color } : {}),
					known: !!slider,
				};
			});
		return {
			lanes,
			armed: this.armed,
			recording: this.armed && song.playing,
			overridden: lanes.some((lane) => !lane.on),
			...(song.problem ? { problem: song.problem } : {}),
		};
	}

	/**
	 * For the integration test: the file's text ('' when there is no file), the lanes with their point counts, the
	 * view as the Arrangement gets it, and what playback sent and heard back.
	 */
	current(document: vscode.TextDocument): {
		path: string;
		text: string;
		lanes: { key: string; points: number; on: boolean; known: boolean }[];
		view: AutomationView;
		echoes: AutomationEcho[];
		overrides: number;
		takes: number;
		recording: boolean;
	} {
		const song = this.song(document);
		const view = this.view(document);
		return {
			path: vscode.workspace.asRelativePath(song.uri),
			text: song.text ?? '',
			lanes: view.lanes.map((lane) => ({ key: lane.key, points: lane.points.length, on: lane.on, known: lane.known })),
			view,
			echoes: [...this.echoes],
			overrides: this.overrides,
			takes: this.takes,
			recording: !!song.take,
		};
	}

	/** Waits for the file to be read and for every write to land. For the integration test. */
	async settled(document: vscode.TextDocument): Promise<void> {
		const song = this.song(document);
		await song.loaded;
		await song.writing;
	}
}
