import * as vscode from 'vscode';
import { type ActivityReport, type ArrangementMode, songBars, type FromArrangement, type JumpState, type Lane, laneKey, songSections, type ToArrangement } from '../shared/arrangement';
import type { AutomationView, Point } from '../shared/automation';
import { memberToggleEdits, readChains } from '../shared/chains';
import { type ClockSnapshot, parseArrangement } from '../shared/controls';
import { lf } from '../shared/sync';
import type { ClipLaunch, ClipLaunchView } from '../shared/clipLaunch';
import { type ClipGesture, type CopiedClip, clipGesture, copyClip, singleEdit, soloClipCode } from '../shared/clipEdit';
import { CLIP_KEY, partForm, partForms } from '../shared/partClips';
import { partLanes, type PartLanes, partSpan } from '../shared/partLanes';
import type { ArrangementStyle } from '../shared/arrangeCut';
import { partRunGesture } from '../shared/runGestures';
import type { RingView } from '../shared/controlSurface/ring';
import type { SurfaceSession } from '../shared/controlSurface/sessionPads';
import { type SongSession, surfaceSession, withTime } from '../shared/controlSurface/songSession';
import { viewMessageProblem } from '../shared/viewMessages';
import { applyEdits } from './textEdits';

export type ClipMidiMessage = Extract<FromArrangement, { type: 'clipMidi' }>;
export type ClipFileMessage = Extract<ToArrangement, { type: 'clipFile' }>;

export interface ArrangementActions {
	/** A song tab shows the Arrangement or the Session, or none does: the engines sample their parts only while one does. */
	want(on: boolean): void;
	/** The song in front shows `mode` in its tab's viewport. */
	show(mode: ArrangementMode): Promise<void>;
	/** Plays the song from cycle `cycle` at once (the existing seek of Music Controls). */
	seek(document: vscode.TextDocument, cycle: number): void;
	/** Jumps to a section at the next bar line. False when no engine plays the song. */
	launch(document: vscode.TextDocument, section: number): boolean;
	/** A part (its engine label) loops a section or a clip from the next bar line, or stops there. False when the song does not play. */
	launchClip(document: vscode.TextDocument, launch: ClipLaunch): boolean;
	/** M or S of a chain, the same edit as the gutter's and the Faders view's. */
	toggleChain(document: vscode.TextDocument, chain: number, button: 'mute' | 'solo'): Promise<void>;
	isPlaying(document: vscode.TextDocument): boolean;
	/** A double click on a clip: its part's clip editor, from the clip's first bar, on clip `clip` of a part in clip form. */
	openClip(document: vscode.TextDocument, chain: number, bar: number, clip?: string): void;
	/** Shows the code at `offset` in the song's editor: a double click on a clip of a part made by code. */
	reveal(document: vscode.TextDocument, offset: number): void;
	/** Evaluates the song again if it plays, so an edit of its clips is heard. */
	evaluate(document: vscode.TextDocument): void;
	/** The MIDI menu of a clip (src/extension/clipMidi.ts). `part`: its engine label and its index among the parts; none for a member of a stack. The answer to `drag` goes to the page. */
	clipMidi(document: vscode.TextDocument, part: { label: string; chain: number } | undefined, message: ClipMidiMessage): Promise<ClipFileMessage | undefined>;
	/** A song came to the front. */
	fronted(document: vscode.TextDocument): void;
	/** Starts the song, as Play in Music Controls does. */
	play(document: vscode.TextDocument): void;
	/** The song's automation lanes, as the view draws them. */
	automation(document: vscode.TextDocument): AutomationView;
	/** An edit of a lane, or its LED. */
	automationPoints(document: vscode.TextDocument, key: string, points: Point[]): Promise<void>;
	automationOn(document: vscode.TextDocument, key: string, on: boolean): Promise<void>;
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
	private document?: vscode.TextDocument;
	private timer?: ReturnType<typeof setTimeout>;
	/** The last sampling of each song, by URI, so a song brought back to the front shows its clips at once. */
	private readonly reports = new Map<string, ActivityReport>();
	private readonly clocks = new Map<string, ClockSnapshot>();
	/** A launch asked for while the song was stopped: it starts, then goes there. */
	private startAt?: { uri: string; section: number };
	/** For the integration test. */
	private lastState?: Extract<FromArrangement, { type: 'state' }>;
	private readonly jumps: JumpState[] = [];
	/** The parts launched by hand from the grid, as the engine reports them. */
	private launches: ClipLaunchView[] = [];
	/** The cell each part was launched from, by column: a clip can show in several rows. */
	private readonly launchRows = new Map<number, number>();
	/** The scene that waits for its bar. */
	private queued?: { section: number; at: number };
	/** The frames of the control surfaces. While one is connected the engines sample the parts as for a page. */
	private rings: RingView[] = [];
	/** The clip of the last Ctrl+C or Ctrl+X, and the song it came from. */
	private clipboard?: { uri: string; clip: CopiedClip };
	/** The clip gestures, one after the other. */
	private edits: Promise<void> = Promise.resolve();
	pages = 0;

	constructor(
		context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: ArrangementActions,
	) {
		context.subscriptions.push(
			vscode.window.tabGroups.onDidChangeTabs(() => this.follow()),
			vscode.window.tabGroups.onDidChangeTabGroups(() => this.follow()),
			vscode.window.onDidChangeActiveTextEditor(() => this.follow()),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.document !== this.document) return;
				clearTimeout(this.timer);
				this.timer = setTimeout(() => this.send(), PAUSE);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				this.reports.delete(document.uri.toString());
				this.clocks.delete(document.uri.toString());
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
		this.sendTo(key);
	}

	/**
	 * A message of the page of `document`. With two songs side by side a gesture can arrive before VS Code says that its
	 * tab came to the front: it is for the song of its own page.
	 */
	fromPage(document: vscode.TextDocument, message: FromArrangement): void {
		if (document !== this.document) {
			if (message.type === 'state' || message.type === 'log') return;
			if (message.type === 'ready') return this.sendTo(document.uri.toString());
			this.use(document);
		}
		this.handle(message);
	}

	/** The model of a song that is not in front, for its own page. */
	private sendTo(uri: string): void {
		const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri);
		if (document) this.send(document);
	}

	/** The engines sample their parts while a page shows the Arrangement or the Session. */
	private wantActivity(): void {
		this.actions.want(this.visible || this.rings.length > 0);
	}

	/** The control surfaces moved, came or went. */
	setRings(rings: RingView[]): void {
		const changed = !rings.length !== !this.rings.length;
		this.rings = rings;
		if (changed) this.wantActivity();
		this.post({ type: 'rings', rings });
	}

	/** The parts, rows and cells of the Session: read again only for another text or another sampling. */
	private songSession?: { document: vscode.TextDocument; version: number; report?: ActivityReport; session: SongSession };

	/** The Session of the song in front as it is now, for a control surface. */
	session(): SurfaceSession | undefined {
		const document = this.document;
		if (!document) return undefined;
		const report = this.report();
		const read = this.songSession;
		if (!read || read.document !== document || read.version !== document.version || read.report !== report) {
			const { tracks, lanes } = this.partLanes();
			// Half typed code: the pads keep what they had.
			if (tracks.length || read?.document !== document) this.songSession = { document, version: document.version, report, session: surfaceSession(document.uri.toString(), tracks, lanes, this.sections()) };
		}
		const playing = this.actions.isPlaying(document);
		const clock = playing ? this.clocks.get(document.uri.toString()) : undefined;
		return withTime(this.songSession!.session, { playing, ...(clock ? { clock } : {}), launches: this.launches, launchRows: this.launchRows, ...(this.queued ? { queued: this.queued } : {}) });
	}

	/** The engine reported the parts launched by hand. */
	setClipLaunches(document: vscode.TextDocument, launches: ClipLaunchView[]): void {
		if (document !== this.document) return;
		this.launches = launches;
		if (!launches.length) this.launchRows.clear();
		this.post({ type: 'clipLaunches', launches, rows: [...this.launchRows] });
	}

	/** An engine sampled its song after an evaluation. */
	setActivity(document: vscode.TextDocument, report: ActivityReport): void {
		this.reports.set(document.uri.toString(), report);
		this.output.appendLine(`arrangement: ${vscode.workspace.asRelativePath(document.uri)}: ${report.chains.length} parts, ${report.sampled.length} bars sampled in ${report.ms} ms`);
		this.send(document);
	}

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		this.clocks.set(document.uri.toString(), clock);
		if (document === this.document) this.post({ type: 'clock', ...clock });
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		const uri = document.uri.toString();
		if (!on) {
			this.clocks.delete(uri);
			if (document === this.document) this.queued = undefined;
		}
		if (on && this.startAt?.uri === uri) {
			const section = this.startAt.section;
			this.startAt = undefined;
			const start = this.sections()[section]?.start;
			// The song starts at bar 1: going to the section at once cuts nothing.
			if (start) this.actions.seek(document, start);
		}
		if (document === this.document) this.post({ type: 'playing', on });
	}

	setJump(document: vscode.TextDocument, jump: JumpState): void {
		if (document !== this.document) return;
		this.jumps.push(jump);
		if (this.jumps.length > 20) this.jumps.shift();
		this.queued = jump.state === 'queued' ? { section: jump.section, at: jump.at } : undefined;
		this.post({ type: 'jump', ...jump });
		// A scene launch takes every part back to the song.
		if (jump.state === 'queued') this.launches = [];
	}

	/** The automation of a song changed: the view draws its lanes again. */
	automationChanged(uri: vscode.Uri | undefined): void {
		if (!this.visible || !this.document || (uri && uri.toString() !== this.document.uri.toString())) return;
		this.post({ type: 'automation', automation: this.actions.automation(this.document) });
	}

	/** What the view shows, for the integration test. */
	current(): { song?: string; launches: ClipLaunchView[]; sections: string[]; tracks: string[]; lanes: { chain: string; clips: number; spans: string[]; form?: string; generated?: boolean; reason?: string; keys?: string[]; runs?: string[] }[]; sampled: boolean; ms?: number; state?: Extract<FromArrangement, { type: 'state' }>; jumps: JumpState[]; pages: number; automationLanes: number; automationPoints: number } {
		const report = this.report();
		const lanes = this.lanes();
		const automation = this.document ? this.actions.automation(this.document) : undefined;
		return {
			song: this.document && vscode.workspace.asRelativePath(this.document.uri),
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
		if (problem) return this.output.appendLine(`arrangement: message dropped: ${problem}`);
		switch (message.type) {
			case 'ready': {
				this.pages++;
				this.send();
				if (this.launches.length) this.post({ type: 'clipLaunches', launches: this.launches, rows: [...this.launchRows] });
				const document = this.document;
				if (document) {
					const playing = this.actions.isPlaying(document);
					this.post({ type: 'playing', on: playing });
					const clock = this.clocks.get(document.uri.toString());
					if (playing && clock) this.post({ type: 'clock', ...clock });
				}
				return;
			}
			case 'seek':
				if (this.document) this.actions.seek(this.document, message.cycle);
				return;
			case 'launch': {
				const document = this.document;
				if (!document) return;
				if (this.actions.isPlaying(document) && this.actions.launch(document, message.section)) return;
				this.startAt = { uri: document.uri.toString(), section: message.section };
				this.actions.play(document);
				return;
			}
			case 'launchClip':
				if (message.row !== undefined) this.launchRows.set(message.chain, message.row);
				return this.launchClip(message.chain, message.section, message.clip);
			case 'clipEdit':
				void this.clipEdit(message.chain, message.gesture, message.part);
				return;
			case 'clipMidi':
				void this.clipMidi(message);
				return;
			case 'clipRename':
				void this.renameClip(message.chain, message.key);
				return;
			case 'toggle':
				void this.toggle(message.chain, message.button);
				return;
			case 'openClip':
				return this.openClip(message.chain, message.bar, message.clip);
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
				this.output.appendLine(`arrangement: ${message.message}`);
				return;
		}
	}

	/**
	 * A cell of the grid: the part loops that section from the next bar line, or stops there. A clip of a part in clip form
	 * loops its first run in the song, or, with none, plays from code of its own that the engine evaluates.
	 */
	private launchClip(chain: number, section: number | undefined, clip: string | undefined): void {
		const document = this.document;
		if (!document) return;
		const { parts, lanes } = this.partLanes();
		const part = parts[chain];
		const label = lanes[chain]?.chain;
		if (!label || !part) return;
		// The engine knows its parts by label: a member of a stack has none to launch alone.
		if (part.member !== undefined) return void vscode.window.setStatusBarMessage('strdltn: a member of a stack is launched with its stack', 3000);
		chain = part.chain;
		let launch: ClipLaunch = { chain: label, ...(section === undefined ? {} : { section }) };
		if (clip !== undefined) {
			const text = lf(document.getText());
			const form = partForm(text, chain);
			const run = form.form === 'clips' ? form.clips.runs.find((r) => r.key === clip) : undefined;
			const solo = run ? undefined : soloClipCode(text, chain, clip);
			if (!run && !solo) return;
			launch = { chain: label, clip, ...(run ? { span: { start: run.start, length: run.bars } } : { solo }) };
		}
		if (!this.actions.launchClip(document, launch)) void vscode.window.setStatusBarMessage('strdltn: play the song to launch one clip', 3000);
	}

	/**
	 * A double click on a clip: the part's clip editor on it, or, for a part made by code, which no clip editor can edit,
	 * the part's code.
	 */
	private openClip(chain: number, bar: number, clip: string | undefined): void {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		const part = this.partLanes().parts[chain];
		if (!part) return;
		if (part.member === undefined && partForms(text)[part.chain]?.form !== 'other') return this.actions.openClip(document, part.chain, bar, clip);
		this.actions.reveal(document, part.from);
	}

	/**
	 * A gesture on the clips of a part, after those before it: a held Ctrl+D sends the next one before the last edit is in
	 * the text. In the same order a cut copies its clip before it deletes it.
	 */
	private clipEdit(chain: number, gesture: ClipGesture, name?: string): Promise<void> {
		const document = this.document;
		if (!document) return Promise.resolve();
		this.edits = this.edits.then(() => this.writeClipEdit(document, chain, gesture, name)).catch((error: Error) => this.output.appendLine(`arrangement: ${gesture.op} on part ${chain}: ${error.message}`));
		return this.edits;
	}

	/** The new song of a gesture as one edit (one undo step), then heard if it plays. `name`: the part the page showed there. */
	private async writeClipEdit(document: vscode.TextDocument, chain: number, gesture: ClipGesture, name: string | undefined): Promise<void> {
		const text = lf(document.getText());
		const { parts, lanes } = this.partLanes(document);
		const part = parts[chain];
		if (!part) return;
		if (name !== undefined && laneKey(lanes[chain]?.chain ?? '') !== laneKey(name)) return this.output.appendLine(`arrangement: ${gesture.op} dropped: part ${chain} is now ${lanes[chain]?.chain}, the page showed ${name}`);
		const total = songBars(songSections(parseArrangement(text).sections));
		const ours = part.member === undefined && partForms(text)[part.chain]?.form === 'clips';
		if (gesture.op === 'copy') return ours ? this.copy(document, text, part.chain, gesture) : undefined;
		const span = ours ? undefined : partSpan(text, part);
		const style = vscode.workspace.getConfiguration('strdltn').get<ArrangementStyle>('arrangementStyle', 'arrange');
		const result = ours ? clipGesture(text, part.chain, gesture, total, this.pasted(document)) : span ? partRunGesture(text, span, gesture, total, style === 'mask' ? 'mask' : 'arrange') : { refused: 'the code does not parse right now' };
		if (!('refused' in result) && result.code === text) return;
		this.output.appendLine(`arrangement: ${gesture.op} on part ${chain}: ${'refused' in result ? result.refused : 'written'}`);
		const edits = 'refused' in result ? result : { edits: [singleEdit(text, result.code)] };
		if (await applyEdits(document, text, edits)) this.actions.evaluate(document);
	}

	private copy(document: vscode.TextDocument, text: string, chain: number, gesture: Extract<ClipGesture, { op: 'copy' }>): void {
		const clip = copyClip(text, chain, gesture.start, gesture.bars);
		// A copy that failed empties the clipboard: a paste then says so, rather than putting in an older clip.
		this.clipboard = 'refused' in clip ? undefined : { uri: document.uri.toString(), clip };
		this.output.appendLine(`arrangement: copy on part ${chain}: ${'refused' in clip ? clip.refused : `${clip.bars} bars`}`);
		if ('refused' in clip) void vscode.window.setStatusBarMessage(`strdltn: ${clip.refused}`, 5000);
	}

	private async clipMidi(message: ClipMidiMessage): Promise<void> {
		if (!this.document) return;
		const { parts, lanes } = this.partLanes();
		const part = parts[message.chain];
		const label = lanes[message.chain]?.chain;
		const file = await this.actions.clipMidi(this.document, part && part.member === undefined && label ? { label, chain: part.chain } : undefined, message);
		if (file) this.post(file);
	}

	/** The clipboard for a paste into `document`: from another song it is only text, its part and key mean nothing here. */
	private pasted(document: vscode.TextDocument): CopiedClip | undefined {
		const board = this.clipboard;
		if (!board || board.uri === document.uri.toString()) return board?.clip;
		const { chain: _chain, key: _key, ...text } = board.clip;
		return text;
	}

	/** Ctrl+R or F2 on a clip: its new name, asked in an input box. */
	private async renameClip(chain: number, key: string): Promise<void> {
		const name = await vscode.window.showInputBox({
			title: `Rename clip ${key}`,
			value: key,
			validateInput: (value) => (CLIP_KEY.test(value) ? undefined : 'A letter, then letters and digits, no spaces'),
		});
		if (name && name !== key) await this.clipEdit(chain, { op: 'rename', key, to: name });
	}

	/** M or S of a lane: the label of its part, or `.hush()` on a member of a stack, as the Faders view writes it. */
	private async toggle(lane: number, button: 'mute' | 'solo'): Promise<void> {
		const document = this.document;
		const part = this.partLanes().parts[lane];
		if (!document || !part) return;
		if (part.member === undefined) return this.actions.toggleChain(document, part.chain, button);
		const text = lf(document.getText());
		await applyEdits(document, text, memberToggleEdits(text, part.member, button));
	}

	private report(document = this.document): ActivityReport | undefined {
		return document && this.reports.get(document.uri.toString());
	}

	/**
	 * The sections of the text now. Not those of the last sampling: after the song stops and gets shorter, the page would
	 * still draw the old bars, and a clip dragged there would be cut off by the edit.
	 */
	private sections(document = this.document) {
		return songSections(document ? parseArrangement(lf(document.getText())).sections : undefined);
	}

	/** The parts of the song and their tracks and lanes (src/shared/partLanes.ts). */
	private partLanes(document = this.document): PartLanes {
		const text = document ? lf(document.getText()) : '';
		const model = readChains(text);
		if ('error' in model) return { parts: [], tracks: [], lanes: [] };
		return partLanes(text, model, this.sections(document), this.report(document));
	}

	private lanes(): Lane[] {
		return this.partLanes().lanes;
	}

	private follow(): void {
		const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
		const uri = input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom ? input.uri : undefined;
		if (!uri || !uri.path.endsWith('.strudel')) return;
		if (this.document?.uri.toString() === uri.toString()) return;
		const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
		if (document) return this.use(document);
		void vscode.workspace.openTextDocument(uri).then(
			(opened) => this.use(opened),
			() => undefined,
		);
	}

	private use(document: vscode.TextDocument): void {
		// The control surfaces play the song in front, so the page of the one before loses their frames.
		if (this.rings.length) this.post({ type: 'rings', rings: [] });
		this.document = document;
		this.queued = undefined;
		this.actions.fronted(document);
		this.send();
		const playing = this.actions.isPlaying(document);
		this.post({ type: 'playing', on: playing });
		const clock = this.clocks.get(document.uri.toString());
		if (playing && clock) this.post({ type: 'clock', ...clock });
	}

	/** The model of a song for its own page. Nothing is built while that page does not show the view: lanes and sections cost a parse each. */
	private send(document = this.document): void {
		if (!document || !this.pageSurfaces.has(document.uri.toString())) return;
		const report = this.report(document);
		const { tracks, lanes } = this.partLanes(document);
		const text = lf(document.getText());
		this.post(
			{
				type: 'model',
				song: document.uri.path.split('/').pop(),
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
		this.post({ type: 'rings', rings: document === this.document ? this.rings : [] }, document);
	}

	/** To the page of `document` alone: another song's page would draw this song's parts. */
	private post(message: ToArrangement, document = this.document): void {
		if (document) this.pageSurfaces.get(document.uri.toString())?.(message);
	}
}
