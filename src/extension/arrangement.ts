import { playingChains, type PlayingSong } from '../shared/partChoice';
import { type Disposable, type Log, notices, type Place, project, type Song, songs, tabs, texts } from '#host';
import { isSong } from './workspace';
import { type ActivityReport, type ArrangementMode, type FromArrangement, type JumpState, type Lane, type LoopBrace, songBars, songSections, type ToArrangement } from '../shared/arrangement';
import type { AutomationView, Point } from '../shared/automation';
import { memberToggleEdits, readChains } from '../shared/chains';
import { type ClockSnapshot, parseArrangement } from '../shared/controls';
import { type ClipLaunch, type ClipLaunchView, launchSpan } from '../shared/clipLaunch';
import { soloClipCode } from '../shared/clipEdit';
import type { SampleFile, SamplePlace } from '../shared/sampleClip';
import { clipFacts } from '../shared/clipFacts';
import { loopRuns, partForm, placeRuns } from '../shared/partClips';
import { partLanes, type PartLanes } from '../shared/partLanes';
import type { RingView } from '../shared/controlSurface/ring';
import { type SongSession, surfaceSession, type TimedSession, withTime } from '../shared/controlSurface/songSession';
import type { ToWebview } from '../shared/protocol';
import { viewMessageProblem } from '../shared/viewMessages';
import { ClipWriter } from './clipWriter';
import { launchSettings } from './launchSettings';
import { applyEdits } from './textEdits';

export type ClipMidiMessage = Extract<FromArrangement, { type: 'clipMidi' }>;
export type ClipFileMessage = Extract<ToArrangement, { type: 'clipFile' }>;

export interface ArrangementActions {
	/** A song tab shows the Arrangement or the Session, or none does: the engines sample their parts only while one does. */
	want(on: boolean): void;
	/** The song in front shows `mode` in its tab's viewport. */
	show(mode: ArrangementMode): Promise<void>;
	/** Plays the song from cycle `cycle` at once (the existing seek of Music Controls). */
	seek(document: Song, cycle: number): void;
	/**
	 * Jumps to a scene at the next bar line and stays there; a part (its engine label) loops a section or a clip, or stops;
	 * or Back to Arrangement. False when no engine plays the song.
	 */
	launch(document: Song, message: Extract<ToWebview, { type: 'launch' | 'launchClip' | 'release' | 'loop' }>): boolean;
	/** M or S of a chain, the same edit as the gutter's and the Faders view's. */
	toggleChain(document: Song, chain: number, button: 'mute' | 'solo'): Promise<void>;
	isPlaying(document: Song): boolean;
	/** A double click on a clip: its part's clip editor, from the clip's first bar, on clip `clip` of a part in clip form. */
	openClip(document: Song, chain: number, bar: number, clip?: string): void;
	/** The Browser on its first screen, to pick a sound for a new part. */
	addPart(): void;
	/** The Devices view on a part: a click on its title in the Session. */
	devices(chain: number, quiet: boolean): void;
	/** Shows the code at `offset` in the song's editor: a double click on a clip of a part made by code. */
	reveal(document: Song, offset: number): void;
	/** Evaluates the song again if it plays, so an edit of its clips is heard. */
	evaluate(document: Song): void;
	/** The MIDI menu of a clip (src/extension/clipMidi.ts). `part`: its engine label and its index among the parts; none for a member of a stack. The answer to `drag` goes to the page. */
	clipMidi(document: Song, part: { label: string; chain: number } | undefined, message: ClipMidiMessage): Promise<ClipFileMessage | undefined>;
	/** Audio files dropped on a part, or beside the parts. */
	dropSamples(document: Song, place: SamplePlace, samples: SampleFile[], scenes: boolean): void;
	/** An audio file dropped on the code of a clip, which plays it from then on. */
	dropOnClip(document: Song, chain: number, clip: string, samples: SampleFile[]): void;
	/** A song came to the front. */
	fronted(document: Song): void;
	/** Starts the song, as Play in Music Controls does. */
	play(document: Song): void;
	/** The song's automation lanes, as the view draws them. */
	automation(document: Song): AutomationView;
	/** An edit of a lane, or its LED. */
	automationPoints(document: Song, key: string, points: Point[]): Promise<void>;
	automationOn(document: Song, key: string, on: boolean): Promise<void>;
}

/** A pause after typing before the chains are read again, as the Faders view waits. */
const PAUSE = 300;

/**
 * The host of the Arrangement and the Session that a song tab shows in its viewport: the song in front as a timeline of
 * its sections with one lane per part, or as a grid of parts by sections that launches a section on the next bar (Live's
 * Session view). The parts and their colors come from the text (`readChains`), the sections from `arrange()`
 * (`parseArrangement`), and which part plays where from the engine, which samples every part's pattern after each
 * evaluation. See "Arrangement view" in doc/ARCHITECTURE.md.
 */
export class ArrangementView {
	private document?: Song;
	private timer?: ReturnType<typeof setTimeout>;
	/** The last sampling of each song, by URI, so a song brought back to the front shows its clips at once. */
	private readonly reports = new Map<string, ActivityReport>();
	private readonly clocks = new Map<string, ClockSnapshot>();
	/** A launch asked for while the song was stopped: it starts, then goes to the section, or launches the clip. */
	private startAt?: { uri: string; section: number } | { uri: string; clip: ClipLaunch } | { uri: string; cycle: number };
	/** The loop brace of each song. */
	private readonly loops = new Map<string, LoopBrace>();
	/** For the integration test. */
	private lastState?: Extract<FromArrangement, { type: 'state' }>;
	private readonly jumps: JumpState[] = [];
	/** The parts launched by hand from the grid, as the engine reports them. */
	private launches: ClipLaunchView[] = [];
	/** The cell each part was launched from, by column: a clip can show in several rows. */
	private readonly launchRows = new Map<number, number>();
	/** The scene that waits for its bar. */
	private queued?: { section: number; at: number };
	/** The scene that stays until another launch or Back to Arrangement. */
	private held?: number;
	/** The frames of the control surfaces. While one is connected the engines sample the parts as for a page. */
	private rings: RingView[] = [];
	private sampled = false;
	private playingSong?: { document: Song; version: number; report?: ActivityReport; song: PlayingSong };
	readonly writer: ClipWriter;
	pages = 0;

	constructor(
		ends: Disposable[],
		private readonly output: Log,
		private readonly actions: ArrangementActions,
	) {
		this.writer = new ClipWriter(output, { lanes: (song) => this.partLanes(song).lanes, evaluate: (song) => actions.evaluate(song), notice: (song, text) => this.post({ type: 'notice', text }, song), columns: (song, order) => this.moveRows(song, order) });
		ends.push(
			tabs.onChange(() => this.follow()),
			texts.onFront(() => this.follow()),
			songs.onChange((event) => {
				if (event.song !== this.document) return;
				clearTimeout(this.timer);
				this.timer = setTimeout(() => this.send(), PAUSE);
			}),
			songs.onClose((document) => {
				this.reports.delete(document.key);
				this.clocks.delete(document.key);
				if (document !== this.document) return;
				this.document = undefined;
			}),
		);
		this.follow();
	}

	/** The Strudel editors' pages that show the Arrangement or the Session in their viewport, by the URI of their song. */
	private readonly pageSurfaces = new Map<string, (message: ToArrangement) => void>();

	/** True while a page's viewport shows the Arrangement or the Session. */
	get visible(): boolean {
		return this.pageSurfaces.size > 0;
	}

	/** A page's viewport shows the Arrangement or the Session (`post`), or the code again (undefined). */
	setPage(key: string, post: ((message: ToArrangement) => void) | undefined): void {
		if (post) this.pageSurfaces.set(key, post);
		else this.pageSurfaces.delete(key);
		this.wantActivity();
		if (!post) return;
		// What was launched or stopped while the page showed the code.
		if (key === this.document?.key) this.greet();
		else this.sendTo(key);
	}

	/**
	 * A message of the page of `document`. With two songs side by side a gesture can arrive before VS Code says that its
	 * tab came to the front: it is for the song of its own page.
	 */
	fromPage(document: Song, message: FromArrangement): void {
		if (document !== this.document) {
			if (message.type === 'state' || message.type === 'log') return;
			if (message.type === 'ready') return this.sendTo(document.key);
			this.use(document);
		}
		this.handle(message);
	}

	/** The model of a song that is not in front, for its own page. */
	private sendTo(uri: string): void {
		const document = songs.find(uri);
		if (document) this.send(document);
	}

	/** The engines sample their parts while a page shows the Arrangement or the Session. */
	private wantActivity(): void {
		this.actions.want(this.visible || this.rings.length > 0 || this.sampled);
	}

	/** A view follows the parts that play (`playingChains`): the engines sample them as for a page. */
	setSampled(on: boolean): void {
		this.sampled = on;
		this.wantActivity();
	}

	/** The parts of `song` that play at `cycle`, or of its first section. Asked at each clock: the song is read once per text and sampling. */
	playingChains(song: Song, cycle: number | undefined): number[] | undefined {
		const report = this.report(song);
		const read = this.playingSong;
		if (read?.document !== song || read.version !== song.version || read.report !== report) {
			this.playingSong = { document: song, version: song.version, report, song: { ...this.partLanes(song), sections: this.sections(song) } };
		}
		return playingChains(this.playingSong!.song, cycle, song === this.document ? this.launches : []);
	}

	/** The control surfaces moved, came or went. */
	setRings(rings: RingView[]): void {
		const changed = !rings.length !== !this.rings.length;
		this.rings = rings;
		if (changed) this.wantActivity();
		this.post({ type: 'rings', rings, launch: launchSettings() });
	}

	/** The parts, rows and cells of the Session: read again only for another text or another sampling. */
	private songSession?: { document: Song; version: number; report?: ActivityReport; session: SongSession };

	/** The Session of the song in front as it is now, for a control surface. */
	session(): TimedSession | undefined {
		const document = this.document;
		if (!document) return undefined;
		const report = this.report();
		const read = this.songSession;
		if (!read || read.document !== document || read.version !== document.version || read.report !== report) {
			const { tracks, lanes } = this.partLanes();
			// Half typed code: the pads keep what they had.
			if (tracks.length || read?.document !== document) this.songSession = { document, version: document.version, report, session: surfaceSession(document.key, tracks, lanes, this.sections(), document.text) };
		}
		const playing = this.actions.isPlaying(document);
		const clock = playing ? this.clocks.get(document.key) : undefined;
		return withTime(this.songSession!.session, { playing, ...(clock ? { clock } : {}), launches: this.launches, launchRows: this.launchRows, ...(this.queued ? { queued: this.queued } : {}) });
	}

	/** The engine reported the parts launched by hand. */
	setClipLaunches(document: Song, launches: ClipLaunchView[]): void {
		if (document !== this.document) return;
		this.launches = launches;
		if (!launches.length) this.launchRows.clear();
		this.post({ type: 'clipLaunches', launches, rows: [...this.launchRows] });
	}

	/** An engine sampled its song after an evaluation. */
	setActivity(document: Song, report: ActivityReport): void {
		this.reports.set(document.key, report);
		this.output.line(`arrangement: ${project.label(document.place)}: ${report.chains.length} parts, ${report.sampled.length} bars sampled in ${report.ms} ms`);
		this.send(document);
	}

	setClock(document: Song, clock: ClockSnapshot): void {
		this.clocks.set(document.key, clock);
		if (document === this.document) this.post({ type: 'clock', ...clock });
	}

	setPlaying(document: Song, on: boolean): void {
		const uri = document.key;
		if (!on) {
			this.clocks.delete(uri);
			if (document === this.document) this.queued = this.held = undefined;
		}
		if (on && this.startAt?.uri === uri) {
			const wanted = this.startAt;
			this.startAt = undefined;
			if ('cycle' in wanted) this.actions.seek(document, wanted.cycle);
			else this.actions.launch(document, 'clip' in wanted ? { type: 'launchClip', ...wanted.clip } : { type: 'launch', section: wanted.section, now: true });
		}
		if (on) this.sendLoop(document);
		if (document === this.document) this.post({ type: 'playing', on });
	}

	setJump(document: Song, jump: JumpState): void {
		if (document !== this.document) return;
		this.jumps.push(jump);
		if (this.jumps.length > 20) this.jumps.shift();
		this.queued = jump.state === 'queued' ? { section: jump.section, at: jump.at } : undefined;
		this.post({ type: 'jump', ...jump });
		if (jump.state === 'landed') this.held = jump.section;
		else if (jump.state === 'released') this.held = undefined;
		this.postHeld();
		// A scene launch takes every part back to the song.
		if (jump.state === 'queued') this.launches = [];
	}

	private postHeld(): void {
		this.post({ type: 'held', ...(this.held === undefined ? {} : { section: this.held }) });
	}

	/** The automation of a song changed: the view draws its lanes again. */
	automationChanged(uri: Place | undefined): void {
		if (!this.visible || !this.document || (uri && uri.key !== this.document.key)) return;
		this.post({ type: 'automation', automation: this.actions.automation(this.document) });
	}

	/** What the view shows, for the integration test. */
	current(): { song?: string; launches: ClipLaunchView[]; sections: string[]; tracks: string[]; lanes: { chain: string; clips: number; spans: string[]; form?: string; generated?: boolean; reason?: string; keys?: string[]; runs?: string[] }[]; sampled: boolean; ms?: number; state?: Extract<FromArrangement, { type: 'state' }>; jumps: JumpState[]; pages: number; automationLanes: number; automationPoints: number } {
		const report = this.report();
		const lanes = this.lanes();
		const automation = this.document ? this.actions.automation(this.document) : undefined;
		return {
			song: this.document && project.label(this.document.place),
			launches: [...this.launches],
			sections: this.sections().map((s) => `${s.label}@${s.start}+${s.cycles}`),
			tracks: this.partLanes().tracks.map((t) => t.label),
			lanes: lanes.map((lane) => ({ chain: lane.chain, clips: lane.clips.length, spans: lane.clips.map((c) => `${c.start}+${c.bars}`), form: lane.form, generated: lane.generated, reason: lane.reason, ...(lane.keys ? { keys: lane.keys, runs: lane.clips.map((c) => `${c.key}@${c.start}+${c.bars}`) } : {}) })),
			sampled: !!report,
			ms: report?.ms,
			state: this.lastState,
			jumps: [...this.jumps],
			pages: this.pages,
			// From the host, so they are there while the view is closed; the page's own count is in `state`.
			automationLanes: automation?.lanes.length ?? 0,
			automationPoints: automation?.lanes.reduce((sum, lane) => sum + lane.points.length, 0) ?? 0,
		};
	}

	/** Shows a mode in the song tab in front and returns what its page reports after it has drawn. For the integration test. */
	async show(mode: ArrangementMode): Promise<Extract<FromArrangement, { type: 'state' }> | undefined> {
		await this.actions.show(mode);
		this.lastState = undefined;
		for (let i = 0; i < 30; i++) {
			this.send();
			this.post({ type: 'report' });
			await new Promise((resolve) => setTimeout(resolve, 200));
			const state = this.lastState as Extract<FromArrangement, { type: 'state' }> | undefined;
			if (state?.mode === mode) break;
		}
		return this.lastState;
	}

	/** A message for the song in front, as its page would send it: from a control surface or the integration test. */
	receive(message: FromArrangement): void {
		this.handle(message);
	}

	private handle(message: FromArrangement): void {
		const problem = viewMessageProblem('arrangement', message);
		if (problem) return this.output.line(`arrangement: message dropped: ${problem}`);
		switch (message.type) {
			case 'ready':
				this.pages++;
				return this.greet();
			case 'seek':
				return this.document && this.actions.seek(this.document, message.cycle);
			case 'play':
				return this.playFrom(message.cycle);
			case 'loop':
				return this.setLoop(message.loop);
			case 'launch':
				return this.launchScene(message.section);
			case 'release':
				return void (this.document && this.actions.launch(this.document, message));
			case 'launchClip':
				if (message.row !== undefined) this.launchRows.set(message.chain, message.row);
				return this.launchClip(message.chain, message.section, message.clip, message.row);
			case 'clipEdit':
			case 'clipBlock':
			case 'partEdit':
			case 'sceneEdit':
			case 'timeEdit':
			case 'clipLength':
			case 'clipRename':
				return void (this.document && this.edit(this.document, message));
			case 'dropSamples': {
				const part = message.chain === undefined ? undefined : this.partLanes().parts[message.chain];
				const chain = part && part.member === undefined ? part.chain : undefined;
				if (!this.document) return;
				if (message.clip !== undefined && chain !== undefined) return this.actions.dropOnClip(this.document, chain, message.clip, message.samples);
				return this.actions.dropSamples(this.document, { ...message, chain }, message.samples, !!message.scenes);
			}
			case 'clipMidi':
				void this.clipMidi(message);
				return;
			case 'toggle':
				return void this.toggle(message.chain, message.button);
			case 'openClip':
				return this.openClip(message.chain, message.bar, message.clip);
			case 'addPart':
				return this.actions.addPart();
			case 'devices':
				return this.showDevices(message.chain, message.quiet);
			case 'automationPoints':
				if (this.document) void this.actions.automationPoints(this.document, message.key, message.points);
				return;
			case 'automationOn':
				if (this.document) void this.actions.automationOn(this.document, message.key, message.on);
				return;
			case 'state':
				this.lastState = message;
				return;
			case 'log':
				this.output.line(`arrangement: ${message.message}`);
				return;
		}
	}

	/** A page that just opened gets the song and what plays in it. */
	private greet(): void {
		this.send();
		this.post({ type: 'clipLaunches', launches: this.launches, rows: [...this.launchRows] });
		this.postHeld();
		if (this.document) this.tellTime(this.document);
	}

	/** The loop of a song, whether it plays, and where it is. */
	private tellTime(document: Song): void {
		const loop = this.loops.get(document.key);
		if (loop) this.post({ type: 'loop', loop });
		const playing = this.actions.isPlaying(document);
		this.post({ type: 'playing', on: playing });
		const clock = this.clocks.get(document.key);
		if (playing && clock) this.post({ type: 'clock', ...clock });
	}

	private playFrom(cycle: number): void {
		const document = this.document;
		if (!document) return;
		if (this.actions.isPlaying(document)) return this.actions.seek(document, cycle);
		if (cycle > 0) this.startAt = { uri: document.key, cycle };
		this.actions.play(document);
	}

	private setLoop(loop: LoopBrace | undefined): void {
		const document = this.document;
		if (!document) return;
		if (loop) this.loops.set(document.key, loop);
		else this.loops.delete(document.key);
		this.post({ type: 'loop', ...(loop ? { loop } : {}) });
		if (this.actions.isPlaying(document)) this.sendLoop(document, true);
	}

	/** The loop to the engine of a song that plays. `off`: also that there is none. */
	private sendLoop(document: Song, off = false): void {
		const loop = this.loops.get(document.key);
		if (loop?.on) this.actions.launch(document, { type: 'loop', range: { start: loop.start, bars: loop.bars } });
		else if (off) this.actions.launch(document, { type: 'loop' });
	}

	/** A strip of the Faders is in another place: its part moves in the song, in turn with the edits made here. */
	moveStrip(song: Song, label: string, from: number, before: number): Promise<void> {
		return this.writer.strip(song, label, from, before);
	}

	private launchScene(section: number): void {
		const document = this.document;
		if (!document) return;
		if (this.actions.isPlaying(document) && this.actions.launch(document, { type: 'launch', section })) return;
		this.startAt = { uri: document.key, section };
		this.actions.play(document);
	}

	/** What the hand does to the clips and the scenes, written into the song. */
	private edit(song: Song, message: Extract<FromArrangement, { type: 'clipEdit' | 'clipBlock' | 'partEdit' | 'sceneEdit' | 'timeEdit' | 'clipLength' | 'clipRename' }>): void {
		if (message.type === 'clipEdit') void this.writer.gesture(song, message.chain, message.gesture, message.part, message.scenes);
		else if (message.type === 'clipBlock') void this.writer.block(song, message.gestures, message.keep);
		else if (message.type === 'partEdit') void this.writer.part(song, message);
		else if (message.type === 'sceneEdit') void this.writer.scenes(song, message);
		else if (message.type === 'timeEdit') void this.writer.time(song, message);
		else if (message.type === 'clipLength') void this.writer.length(song, message);
		else void this.writer.rename(song, message.chain, message.key);
	}

	/** The columns changed places: the cell a part was launched from is in its column of now. */
	private moveRows(song: Song, order: readonly (number | undefined)[]): void {
		if (song !== this.document) return;
		const rows = new Map(this.launchRows);
		this.launchRows.clear();
		order.forEach((old, column) => {
			const row = old === undefined ? undefined : rows.get(old);
			if (row !== undefined) this.launchRows.set(column, row);
		});
		this.post({ type: 'clipLaunches', launches: this.launches, rows: [...this.launchRows] });
	}

	private showDevices(part: number, quiet = false): void {
		const chain = this.partLanes().parts[part]?.chain;
		if (chain !== undefined) this.actions.devices(chain, quiet);
	}

	/**
	 * A cell of the grid: the part loops that section from the next bar line, or stops there. A clip of a part in clip form
	 * loops as it plays in the scene of its row (or its first run in the song: a clip below the scenes has none), or, with
	 * no run, plays from code of its own that the engine evaluates.
	 */
	private launchClip(chain: number, section: number | undefined, clip: string | undefined, row?: number): void {
		const document = this.document;
		if (!document) return;
		const { parts, lanes } = this.partLanes();
		const part = parts[chain];
		const label = lanes[chain]?.chain;
		if (!label || !part) return;
		// The engine knows its parts by label: a member of a stack has none to launch alone.
		if (part.member !== undefined) return void notices.hint('strdltn: a member of a stack is launched with its stack', 3000);
		chain = part.chain;
		let launch: ClipLaunch = { chain: label, ...(section === undefined ? {} : { section }) };
		if (clip !== undefined) {
			const text = document.text;
			const form = partForm(text, chain);
			const runs = form.form === 'clips' ? placeRuns(loopRuns(form.clips.runs, songBars(this.sections()))) : [];
			const span = launchSpan(runs, clip, row === undefined ? undefined : this.sections()[row]);
			const solo = span ? undefined : soloClipCode(text, chain, clip);
			if (!span && !solo) return;
			launch = { chain: label, clip, ...(span ? { span } : { solo }) };
		}
		if (this.actions.launch(document, { type: 'launchClip', ...launch })) return;
		// An empty launch stops a part: nothing plays yet.
		if (launch.section === undefined && launch.clip === undefined) return;
		this.startAt = { uri: document.key, clip: launch };
		this.actions.play(document);
	}

	/**
	 * A double click on a clip: the part's clip editor on it, or, for a part made by code, which no clip editor can edit,
	 * the part's code.
	 */
	private openClip(chain: number, bar: number, clip: string | undefined): void {
		const document = this.document;
		if (!document) return;
		const text = document.text;
		const part = this.partLanes().parts[chain];
		if (!part) return;
		// The page asks for an editor by the same reading. A part made by code may still have one, which shows what plays.
		if (clipFacts(text, chain, { clip, bar })?.editor) return this.actions.openClip(document, part.chain, bar, clip);
		this.actions.reveal(document, part.from);
	}

	private async clipMidi(message: ClipMidiMessage): Promise<void> {
		if (!this.document) return;
		const { parts, lanes } = this.partLanes();
		const part = parts[message.chain];
		const label = lanes[message.chain]?.chain;
		const file = await this.actions.clipMidi(this.document, part && part.member === undefined && label ? { label, chain: part.chain } : undefined, message);
		if (file) this.post(file);
	}

	/** M or S of a lane: the label of its part, or `.hush()` on a member of a stack, as the Faders view writes it. */
	private async toggle(lane: number, button: 'mute' | 'solo'): Promise<void> {
		const document = this.document;
		const part = this.partLanes().parts[lane];
		if (!document || !part) return;
		if (part.member === undefined) return this.actions.toggleChain(document, part.chain, button);
		const text = document.text;
		await applyEdits(document, memberToggleEdits(text, part.member, button));
	}

	private report(document = this.document): ActivityReport | undefined {
		return document && this.reports.get(document.key);
	}

	/**
	 * The sections of the text now. Not those of the last sampling: after the song stops and gets shorter, the page would
	 * still draw the old bars, and a clip dragged there would be cut off by the edit.
	 */
	private sections(document = this.document) {
		return songSections(document ? parseArrangement(document.text).sections : undefined);
	}

	/** The parts of the song and their tracks and lanes (src/shared/partLanes.ts). */
	private partLanes(document = this.document): PartLanes {
		const text = document ? document.text : '';
		const model = readChains(text);
		if ('error' in model) return { parts: [], tracks: [], lanes: [] };
		return partLanes(text, model, this.sections(document), this.report(document));
	}

	private lanes(): Lane[] {
		return this.partLanes().lanes;
	}

	private follow(): void {
		const place = tabs.front?.place;
		if (!isSong(place)) return;
		if (this.document?.key === place.key) return;
		const document = songs.find(place);
		if (document) return this.use(document);
		void songs.read(place).then(
			(opened) => this.use(opened),
			() => undefined,
		);
	}

	private use(document: Song): void {
		// The control surfaces play the song in front, so the page of the one before loses their frames.
		if (this.rings.length) this.post({ type: 'rings', rings: [], launch: launchSettings() });
		this.document = document;
		this.queued = undefined;
		this.actions.fronted(document);
		this.send();
		this.tellTime(document);
	}

	/** The model of a song for its own page. Nothing is built while that page does not show the view: lanes and sections cost a parse each. */
	private send(document = this.document): void {
		if (!document || !this.pageSurfaces.has(document.key)) return;
		const report = this.report(document);
		const { tracks, lanes } = this.partLanes(document);
		const text = document.text;
		this.post(
			{
				type: 'model',
				song: document.name,
				tracks,
				sections: this.sections(document),
				lanes,
				endless: !parseArrangement(text).sections.length,
				sampled: !!report,
				ms: report?.ms,
				stale: 'error' in readChains(text) || undefined,
				automation: this.actions.automation(document),
			},
			document,
		);
		this.post({ type: 'rings', rings: document === this.document ? this.rings : [], launch: launchSettings() }, document);
	}

	/** To the page of `document` alone: another song's page would draw this song's parts. */
	private post(message: ToArrangement, document = this.document): void {
		if (document) this.pageSurfaces.get(document.key)?.(message);
	}
}
