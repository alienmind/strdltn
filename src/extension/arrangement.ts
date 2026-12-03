import * as vscode from 'vscode';
import {
	type ActivityReport,
	type ArrangementMode,
	type ArrangementTrack,
	buildLanes,
	runLane,
	songBars,
	type FromArrangement,
	type JumpState,
	type Lane,
	laneKey,
	songSections,
	type ToArrangement,
} from '../shared/arrangement';
import type { AutomationView, Point } from '../shared/automation';
import { type MixerChain, readChains } from '../shared/chains';
import { type ClockSnapshot, parseArrangement } from '../shared/controls';
import { lf } from '../shared/sync';
import type { ClipLaunch, ClipLaunchView } from '../shared/clipLaunch';
import { type ClipGesture, type CopiedClip, clipGesture, copyClip, singleEdit, soloClipCode } from '../shared/clipEdit';
import { generatedClips } from '../shared/generatedClips';
import { CLIP_KEY, partForm, partForms } from '../shared/partClips';
import { applyEdits } from './textEdits';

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
	private chains: MixerChain[] = [];
	private stale = false;
	/** The song changed while no page showed the view: read on the next show, `ready`, message or `current()`. */
	private unread = false;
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
	/** The clip of the last Ctrl+C or Ctrl+X, and the song it came from. */
	private clipboard?: { uri: string; clip: CopiedClip };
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
				this.timer = setTimeout(() => this.read(), PAUSE);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				this.reports.delete(document.uri.toString());
				this.clocks.delete(document.uri.toString());
				if (document !== this.document) return;
				this.document = undefined;
				this.chains = [];
				this.send();
			}),
		);
		this.follow();
	}

	/** The Strudel editors' pages that show the Arrangement or the Session in their viewport, by a key of the page. */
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
		if (post && this.unread) this.read();
	}

	/** A message of a page's viewport. */
	fromPage(message: FromArrangement): void {
		this.handle(message);
	}

	/** The engines sample their parts while a page shows the Arrangement or the Session. */
	private wantActivity(): void {
		this.actions.want(this.visible);
	}

	/** The engine reported the parts launched by hand. */
	setClipLaunches(document: vscode.TextDocument, launches: ClipLaunchView[]): void {
		if (document !== this.document) return;
		this.launches = launches;
		this.post({ type: 'clipLaunches', launches });
	}

	/** An engine sampled its song after an evaluation. */
	setActivity(document: vscode.TextDocument, report: ActivityReport): void {
		this.reports.set(document.uri.toString(), report);
		this.output.appendLine(`arrangement: ${vscode.workspace.asRelativePath(document.uri)}: ${report.chains.length} parts, ${report.sampled.length} bars sampled in ${report.ms} ms`);
		if (document === this.document) this.send();
	}

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		this.clocks.set(document.uri.toString(), clock);
		if (document === this.document) this.post({ type: 'clock', ...clock });
	}

	setPlaying(document: vscode.TextDocument, on: boolean): void {
		const uri = document.uri.toString();
		if (!on) this.clocks.delete(uri);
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
		if (this.unread) this.readNow();
		const report = this.report();
		const lanes = this.lanes();
		const automation = this.document ? this.actions.automation(this.document) : undefined;
		return {
			song: this.document && vscode.workspace.asRelativePath(this.document.uri),
			launches: [...this.launches],
			sections: this.sections().map((s) => `${s.label}@${s.start}+${s.cycles}`),
			tracks: this.tracks().map((t) => t.label),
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

	/** A message as the page would send it. For the integration test. */
	receive(message: FromArrangement): void {
		this.handle(message);
	}

	private handle(message: FromArrangement): void {
		if (this.unread) this.readNow();
		switch (message.type) {
			case 'ready': {
				this.pages++;
				this.send();
				if (this.launches.length) this.post({ type: 'clipLaunches', launches: this.launches });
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
				return this.launchClip(message.chain, message.section, message.clip);
			case 'clipEdit':
				void this.clipEdit(message.chain, message.gesture);
				return;
			case 'clipRename':
				void this.renameClip(message.chain, message.key);
				return;
			case 'toggle':
				if (this.document) void this.actions.toggleChain(this.document, message.chain, message.button);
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
		const label = this.lanes()[chain]?.chain;
		if (!label) return;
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
		if (partForms(text)[chain]?.form !== 'other') return this.actions.openClip(document, chain, bar, clip);
		const model = readChains(text);
		const part = 'error' in model ? undefined : model.chains[chain];
		if (part) this.actions.reveal(document, part.from);
	}

	/**
	 * A gesture on the clips of a part: the new song as one edit (one undo step), then heard if it plays. A copy is read
	 * here at once, before the delete of a cut that the page sends right after it.
	 */
	private async clipEdit(chain: number, gesture: ClipGesture): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		if (gesture.op === 'copy') return this.copy(document, text, chain, gesture);
		const result = clipGesture(text, chain, gesture, songBars(songSections(parseArrangement(text).sections)), this.pasted(document));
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

	private report(): ActivityReport | undefined {
		return this.document && this.reports.get(this.document.uri.toString());
	}

	/**
	 * The sections of the text now. Not those of the last sampling: after the song stops and gets shorter, the page would
	 * still draw the old bars, and a clip dragged there would be cut off by the edit.
	 */
	private sections() {
		return songSections(this.document ? parseArrangement(lf(this.document.getText())).sections : undefined);
	}

	private tracks(): ArrangementTrack[] {
		return this.chains.map((chain) => ({ label: chain.label, name: chain.name, color: chain.color, muted: chain.muted, solo: chain.solo }));
	}

	/**
	 * One lane per chain of the text, matched to the engine's parts by label (`$:` parts by their order, `$#0`, `$#1`), and
	 * then without mute and solo marks: right after an M click the text says `_$kick` and the last sampling `$kick`.
	 */
	private lanes(): Lane[] {
		const report = this.report();
		const built = report ? buildLanes(report) : [];
		const text = this.document ? lf(this.document.getText()) : '';
		const forms = partForms(text);
		const sections = this.sections();
		let anonymous = 0;
		return this.chains.map((chain, index) => {
			const label = chain.label === '$' ? `$#${anonymous++}` : chain.label;
			const match = <T extends { chain: string }>(list: T[]) => list.find((lane) => lane.chain === label) ?? list.find((lane) => laneKey(lane.chain) === laneKey(label));
			const form = forms[index];
			if (form?.form === 'clips') {
				// A part in clip form draws its runs as the code says them, before and between samplings.
				const { runs, clips, total } = form.clips;
				const lane = runLane(label, runs, sections, report?.sampled ?? [], report && match(report.chains));
				return { ...lane, form: 'clips', keys: clips.map((c) => c.key), ...(total !== songBars(sections) ? { mismatch: total } : {}) };
			}
			const sampled = match(built);
			if (form?.form === 'other') {
				// A generated part: where the engine heard it, else where its code says it plays.
				const clips = sampled ? sampled.clips : generatedClips(text, index, sections, songBars(sections));
				return { ...(sampled ?? {}), chain: label, clips, generated: true, reason: form.reason };
			}
			const lane = sampled ?? { chain: label, clips: [] };
			return form?.form === 'plain' ? { ...lane, form: 'plain' } : { ...lane, reason: 'the code does not parse right now' };
		});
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
		this.document = document;
		this.chains = [];
		this.read();
		const playing = this.actions.isPlaying(document);
		this.post({ type: 'playing', on: playing });
		const clock = this.clocks.get(document.uri.toString());
		if (playing && clock) this.post({ type: 'clock', ...clock });
	}

	private read(): void {
		if (!this.document) return;
		// With no page to show it an edit costs nothing here: the next show, `ready`, message or `current()` reads.
		if (!this.visible) {
			this.unread = true;
			return;
		}
		this.readNow();
		this.send();
	}

	private readNow(): void {
		this.unread = false;
		if (!this.document) return;
		const result = readChains(lf(this.document.getText()));
		if ('error' in result) this.stale = true;
		else {
			this.chains = result.chains;
			this.stale = false;
		}
	}

	/** The model for the pages. Nothing is built while none shows the view: lanes and sections cost a parse each. */
	private send(): void {
		if (!this.visible) return;
		const report = this.report();
		this.post({
			type: 'model',
			song: this.document?.uri.path.split('/').pop(),
			tracks: this.tracks(),
			sections: this.sections(),
			lanes: this.lanes(),
			sampled: !!report,
			ms: report?.ms,
			stale: this.stale || undefined,
			automation: this.document ? this.actions.automation(this.document) : undefined,
		});
	}

	private post(message: ToArrangement): void {
		for (const post of this.pageSurfaces.values()) post(message);
	}
}
