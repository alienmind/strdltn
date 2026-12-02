import * as vscode from 'vscode';
import { assignMissingColorEdits, colorEdit, duckEdits, type Edits, gainEdit, labelEdit, memberToggleEdits, type MixerModel, readChains, scopeEdit, unduckEdits } from '../shared/chains';
import { controlEdits, isSongControl, type SongControl } from '../shared/controlEdits';
import { type ClockSnapshot, type ControlsState, type FromControls, isTransportAction, type MachineControl, parseArrangement, type TransportAction } from '../shared/controls';
import { type LfoInCode, lfoEdits, lfoRemoveEdits, lfoUpdateEdits, readLfos } from '../shared/lfo';
import { liveChains, liveEdits } from '../shared/midiIn';
import type { FromMixer, ToMixer } from '../shared/mixer';
import type { ScopeFrame } from '../shared/protocol';
import { ScopeTally } from '../shared/scopeTally';
import { songScaleView } from '../shared/songScale';
import { lf, lineColumn } from '../shared/sync';
import { SongHistory } from './songHistory';
import { setPage, type Surface } from './surface';
import { Performance } from './performance';
import { applyEdits } from './textEdits';
import { setMixerTitle } from './mixerTitle';
import type { Switch } from '../shared/switch';
import type { MachineControls } from './machine';

export interface MixerActions {
	/** Puts the cursor at an offset of a song, in whichever editor shows it. */
	reveal(document: vscode.TextDocument, offset: number): void;
	/** Gives a slider move to the engine of the song, which changes the sound and writes the number; false when none has it. */
	moveSlider(document: vscode.TextDocument, index: number, from: number | undefined, value: string): boolean;
	/** Evaluates the song again when it is playing, so a mute or solo is heard at once. */
	evaluate(document: vscode.TextDocument): void;
	/** MIDI learn for the slider whose number starts at `from`; `toggle` takes a knob that is there off instead. */
	learnKnob(document: vscode.TextDocument, from: number, toggle?: boolean): Promise<void>;
	/** Plays, stops, records or renders the song, as the buttons of Music Controls ask. Stop comes also with no song. */
	transport(document: vscode.TextDocument | undefined, action: Exclude<TransportAction, 'undo' | 'redo'>): void;
	isPlaying(document: vscode.TextDocument): boolean;
	/** Record is on, or a render is being made, for the song. */
	busy(document: vscode.TextDocument): { recording: boolean; rendering: boolean };
	/** What Music Controls show changed. */
	controls(state: ControlsState): void;
	/** The speaker guard: the LIM button of the Master strip. */
	limiter?: Switch;
	/** The machine's settings in Music Controls (MAP, recording); MAP also maps faders here. */
	machine?: MachineControls;
	/** A of a strip: arms the part's recording with no editor open, or ends the take. */
	armPart?(document: vscode.TextDocument, chain: number): void;
	/** Whether the active document currently has an evaluation error. */
	hasError?(document: vscode.TextDocument): boolean;
	/** A Browser item was dropped onto the Mixer to append as a new chain. */
	dropItem?(document: vscode.TextDocument, info: { id?: string; index?: number; text?: string }): Promise<void>;
	/** The pointer came into the Mixer's strips: the drop relay of the Browser decides whether it was a drop. */
	pointerEntered?(document: vscode.TextDocument): void;
	/** Record Automation or Re-enable Automation, from Music Controls. */
	automation?(document: vscode.TextDocument | undefined, action: 'record' | 'reenable'): void;
	/** What the automation buttons of Music Controls show for a song. */
	automationState?(document: vscode.TextDocument | undefined): { armed: boolean; overridden: boolean };
	/** The Faders view can be seen. The streams that only animate it (levels, clock, live sliders) are not posted otherwise. */
	visible?(): boolean;
	/** The song in front changed. */
	frontChanged?(): void;
}

/** A message of the page that is an edit of the song, read from the text as it is now: one undo step. */
type SongEdit = Extract<FromMixer, { type: 'lfo' | 'lfoEdit' | 'duck' | 'unduck' | 'live' | 'setColor' | 'assignColors' }>;

/** How long a fader waits after its last move before it writes the code, when no engine has the song. As the stage's sliders did. */
const WRITE_PAUSE = 150;

/** A pause after typing before the model is read again. Long enough to skip a half typed word, short enough to feel live. */
const PAUSE = 300;

/**
 * The Mixer: a page in the bottom panel, or floating in a window of its own, with one strip per chain of the song in
 * front, its sliders as faders, and the sidechain cables. The host reads the model from
 * the text with `readChains`; the webview draws it. See "Mixer panel" in doc/DAW-PLAN.md.
 *
 * The song in front is the `.strudel` file of the active tab, in either editor. When the
 * focus goes to something else (the Mixer itself, a terminal, a stage) the Mixer keeps the
 * last song, the way the Outline view does.
 */
export class MixerView implements Surface {
	/** The Mixer's page, docked or floating. */
	private webview?: vscode.Webview;
	private document?: vscode.TextDocument;
	private model?: MixerModel;
	private error?: string;
	private timer?: ReturnType<typeof setTimeout>;
	private lastState?: Extract<FromMixer, { type: 'state' }>;
	/** The strips the page last reported unfolded, kept here so a new page shows the same. */
	private unfolded?: string[];
	/** The scope frames passed on, for the integration test and the log. */
	private readonly scopes = new ScopeTally();
	/** How many pages have said `ready`. A move between dock and float that keeps its page does not count up. */
	pages = 0;
	/** Per-document undo/redo stacks for the Undo and Redo buttons of Music Controls. */
	private readonly history = new SongHistory();

	/** The LFOs of the model, read with it. */
	private lfos: LfoInCode[] = [];
	/** The last value of each slider moved live, by index, with when: newer than the number in the code for a moment. */
	private readonly recent = new Map<number, { value: number; at: number }>();
	/** The macro knobs and snapshot slots, kept in the song. */
	readonly performance = new Performance({
		document: () => this.document,
		moveSlider: (index, value) => this.moveSlider(index, value),
		live: (index) => this.recent.get(index),
		write: (document, text, edits) => this.writeAll(document, text, edits),
		post: (message) => this.post(message),
	});

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: MixerActions,
	) {
		actions.limiter?.onChange((on) => this.post({ type: 'limiter', on }));
		actions.machine?.onChange(() => (this.sendControls(), this.sendParts()));
		actions.machine?.mapMode.onChange((on) => this.post({ type: 'mapMode', on }));
		context.subscriptions.push(
			vscode.window.tabGroups.onDidChangeTabs(() => this.follow()),
			vscode.window.tabGroups.onDidChangeTabGroups(() => this.follow()),
			vscode.window.onDidChangeActiveTextEditor(() => this.follow()),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.document !== this.document) return;
				if (this.history.changed(event)) this.sendControls();
				clearTimeout(this.timer);
				this.timer = setTimeout(() => this.read(), PAUSE);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				this.history.forget(document);
				if (document !== this.document) return;
				this.document = this.model = this.error = undefined;
				this.send();
			}),
		);
		this.follow();
	}

	/** Gives the Mixer a page, docked or floating (see `Place`). It sends the model at once and again on `ready`. */
	attach(webview: vscode.Webview): vscode.Disposable {
		this.webview = webview;
		setPage(this.context, webview, 'mixer');
		const listener = webview.onDidReceiveMessage((message: FromMixer) => this.receive(message));
		return new vscode.Disposable(() => {
			listener.dispose();
			if (this.webview === webview) this.webview = undefined;
		});
	}

	current(): { song?: string; model?: MixerModel; error?: string; state?: Extract<FromMixer, { type: 'state' }>; pages: number; scopeFrames: number; lastScopes: number; meterPeaks: Record<string, [number | null, number | null]> } {
		return { song: this.document && vscode.workspace.asRelativePath(this.document.uri), model: this.model, error: this.error, state: this.lastState, pages: this.pages, scopeFrames: this.scopes.frames, lastScopes: this.scopes.lastScopes, meterPeaks: { ...this.scopes.meterPeaks } };
	}

	/** What Music Controls were sent last. For the integration test. */
	lastControls?: ControlsState;

	/** Unfolds the named strips and folds the others, and returns what the page reports after it has drawn. */
	async show(unfold: string[]): Promise<Extract<FromMixer, { type: 'state' }> | undefined> {
		// A view that was just opened reports its first draw, before the model arrives. Wait for
		// a report with as many strips as the model has.
		const expected = this.model ? this.model.chains.length + (this.model.global.length ? 1 : 0) : 0;
		this.lastState = undefined;
		for (let i = 0; i < 30; i++) {
			this.send();
			this.post({ type: 'show', unfold });
			await new Promise((resolve) => setTimeout(resolve, 200));
			// Set by the message handler meanwhile; the compiler cannot know.
			const state = this.lastState as Extract<FromMixer, { type: 'state' }> | undefined;
			if (state?.strips.length === expected) break;
		}
		return this.lastState;
	}

	/**
	 * Music Controls act on the song the Mixer shows: Play, Stop and BPM come here (from the Browser's host), the
	 * state goes back through `actions.controls`. MAP is not a control of the song: the extension takes it first.
	 */
	control(message: Exclude<FromControls, MachineControl>): void {
		if (isSongControl(message)) return void this.editSong(message);
		if (message.type === 'automation') return this.actions.automation?.(this.document, message.action);
		if (!isTransportAction(message.action)) return;
		if (message.action === 'undo' || message.action === 'redo') return void this.stepHistory(message.action);
		// Stop also with no song here: a Browser preview or a song in another tab may be what plays.
		if (this.document || message.action === 'stop') this.actions.transport(this.document, message.action);
	}

	/**
	 * A sound hot-swap starts or ends: its steps make one stop of the Undo of Music Controls, and a swap that ends where
	 * it began (Escape) leaves none (UndoStack.beginGroup).
	 */
	undoGroup(document: vscode.TextDocument, on: boolean): void {
		const stack = this.history.of(document);
		if (on) stack.beginGroup();
		else stack.endGroup();
		this.sendControls();
	}

	/** How many Undo steps Music Controls hold for a song. For the integration test. */
	undoDepth(document: vscode.TextDocument): number {
		return this.history.depth(document);
	}

	/** Undoes or redoes one edit on the song in front, without stealing focus from the Browser. */
	private async stepHistory(direction: 'undo' | 'redo'): Promise<void> {
		const document = this.document;
		if (!document) return;
		const target = await this.history.step(document, direction);
		if (target !== undefined && !('error' in readChains(target))) this.actions.evaluate(document);
		this.sendControls();
	}

	/** Latest scheduler clock snapshot of the active song for the Browser Transport HUD. */
	private clock?: ClockSnapshot;

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		if (document !== this.document) return;
		this.clock = clock;
		this.sendControls();
		if (this.seen()) this.post({ type: 'clock', clock });
	}

	private seen(): boolean {
		return this.actions.visible?.() ?? true;
	}

	/** The view came into sight: what was not posted while hidden comes now. The next levels frame follows within 50 ms. */
	shown(): void {
		if (this.playing && this.clock) this.post({ type: 'clock', clock: this.clock });
	}

	private arrangementCache?: { uri: string; version: number; value: ReturnType<typeof parseArrangement> };

	/** The song's arrangement, parsed once per version: the clock comes every 400 ms while a song plays. */
	private arrangementOf(document: vscode.TextDocument): ReturnType<typeof parseArrangement> {
		const uri = document.uri.toString();
		const cached = this.arrangementCache;
		if (cached && cached.uri === uri && cached.version === document.version) return cached.value;
		const value = parseArrangement(lf(document.getText()));
		this.arrangementCache = { uri, version: document.version, value };
		return value;
	}

	/** Automation was armed or a lane changed: Music Controls show it. */
	refreshControls(): void {
		this.sendControls();
	}

	/** The song the Faders view and Music Controls act on. */
	front(): vscode.TextDocument | undefined {
		return this.document;
	}

	/** What Music Controls show. Sent on every change of the song, its model, clock, or playing state. */
	private sendControls(): void {
		const song = this.document?.uri.path.split('/').pop();
		const busy = this.document ? this.actions.busy(this.document) : { recording: false, rendering: false };
		const stack = this.document ? this.history.of(this.document) : undefined;
		const { lengthCycles, lengthFixed } = this.document ? this.arrangementOf(this.document) : { lengthCycles: undefined, lengthFixed: undefined };
		const hasError = !!this.error || (this.document ? !!this.actions.hasError?.(this.document) : false);
		this.lastControls = {
			song,
			known: !!this.model,
			tempo: this.model?.tempo && { bpm: this.model.tempo.bpm },
			playing: this.playing,
			error: hasError,
			...busy,
			canUndo: stack?.canUndo() ?? false,
			canRedo: stack?.canRedo() ?? false,
			clock: this.playing ? this.clock : undefined,
			lengthCycles,
			lengthFixed,
			automation: this.actions.automationState?.(this.document),
			...this.actions.machine?.state(),
			...(this.document ? { scale: songScaleView(lf(this.document.getText())) } : {}),
		};
		this.actions.controls(this.lastControls);
	}

	/** A message of the Mixer's page, or as the page would send it (the integration test). */
	receive(message: FromMixer): void {
		switch (message.type) {
			case 'ready':
				return this.ready();
			case 'limiter':
			case 'mapMode':
				return (message.type === 'limiter' ? this.actions.limiter : this.actions.machine?.mapMode)?.set(message.on);
			case 'reveal': {
				const chain = this.model?.chains[message.chain];
				if (chain && this.document) this.actions.reveal(this.document, chain.from);
				return;
			}
			case 'slider':
				return this.moveSlider(message.index, message.value);
			case 'knob': {
				const slider = this.model?.sliders[message.index];
				if (this.document && slider) void this.actions.learnKnob(this.document, slider.from, message.toggle);
				return;
			}
			case 'toggle':
				return void this.toggle(message.chain, message.button);
			case 'member':
				return void this.toggleMember(message.member, message.button);
			case 'arm':
				return void (this.document && this.actions.armPart?.(this.document, message.chain));
			case 'live':
			case 'setColor':
			case 'assignColors':
			case 'duck':
			case 'unduck':
			case 'lfo':
			case 'lfoEdit':
				return void this.edit(message);
			case 'dropItem':
				if (this.document) void this.actions.dropItem?.(this.document, message);
				return;
			case 'pointerEnter':
				if (this.document && message.onStrips) this.actions.pointerEntered?.(this.document);
				return;
			case 'macro':
			case 'macroMap':
			case 'macroEdit':
			case 'snapshot':
			case 'morph':
				return this.perform(message);
			case 'state':
				this.lastState = message;
				if (message.strips.length) this.unfolded = message.strips.filter((strip) => strip.unfolded).map((strip) => strip.name);
				return;
			case 'log':
				this.output.appendLine(`mixer: ${message.message}`);
				return;
			case 'title':
				return setMixerTitle(message);
		}
	}

	/**
	 * A fader moved. Its place in the code is read from the text as it is now, not from the
	 * model, which can be 300 ms old. The index of a slider does not change while only its
	 * number does, so it finds the same slider.
	 *
	 * Half typed code does not parse (a lone `/` while `//` is typed). Then the engine finds
	 * the slider by its index alone: it follows its sliders through every edit since the
	 * last evaluation. Seen in the integration test: the move was dropped before this.
	 */
	moveSlider(index: number, value: string): void {
		const document = this.document;
		if (!document) return;
		const now = readChains(lf(document.getText()));
		const slider = 'error' in now ? undefined : now.sliders[index];
		this.recent.set(index, { value: Number(value), at: Date.now() });
		if (this.actions.moveSlider(document, index, slider?.from, value)) return;
		if (!slider) return;
		// One timer per slider: a macro moves several at once, and one shared timer wrote only the last of them.
		clearTimeout(this.writeTimers.get(index));
		this.writeTimers.set(index, setTimeout(() => {
			this.writeTimers.delete(index);
			const text = lf(document.getText());
			const fresh = readChains(text);
			const target = 'error' in fresh ? undefined : fresh.sliders[index];
			if (!target || text.slice(target.from, target.to) === value) return;
			const from = lineColumn(text, target.from);
			const to = lineColumn(text, target.to);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), value);
			void vscode.workspace.applyEdit(edit);
		}, WRITE_PAUSE));
	}
	private readonly writeTimers = new Map<number, ReturnType<typeof setTimeout>>();

	/**
	 * M or S clicked: the label of the chain gets or loses `_` or `S`, in upstream's
	 * own syntax. G clicked: the chain gets or loses its `.gain(slider(...))`. Read from the text as it is now, written into the document, which
	 * the editor follows like any edit from outside. A song that plays is evaluated again
	 * at once, as Live mutes at once.
	 */
	async toggle(chain: number, button: 'mute' | 'solo' | 'gain' | 'scope'): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		await this.write(document, text, button === 'gain' ? gainEdit(text, chain) : button === 'scope' ? scopeEdit(text, chain) : labelEdit(text, chain, button));
	}

	/** A page came: it gets the model and the state of every button. */
	private ready(): void {
		this.pages++;
		this.send();
		this.post({ type: 'playing', on: this.playing });
		// A page made by a move between dock and float starts with every strip folded.
		if (this.unfolded) this.post({ type: 'show', unfold: this.unfolded });
		this.post({ type: 'limiter', on: this.actions.limiter?.on ?? false });
		this.post({ type: 'mapMode', on: this.actions.machine?.mapMode.on ?? false });
		// A page made again after it was hidden (not kept) gets the clock at once, not at the next tick.
		this.shown();
	}

	/** The macro bar's knobs and snapshot slots. */
	private perform(message: Extract<FromMixer, { type: 'macro' | 'macroMap' | 'macroEdit' | 'snapshot' | 'morph' }>): void {
		if (message.type === 'macro') return this.performance.turnMacro(message.macro, message.value);
		if (message.type === 'morph') return this.performance.morph(message.slot, message.amount);
		if (message.type === 'macroMap') return void this.performance.mapMacro(message.macro, message.slider);
		if (message.type === 'macroEdit') return void this.performance.editMacro(message.macro, message);
		void this.performance.snapshot(message.slot, message.action);
	}

	/** L and A of the strips: the parts with `.midiin`, and the part armed for recording when it is of this song. */
	private sendParts(): void {
		const armed = this.actions.machine?.armedPart();
		const mine = armed && armed.uri === this.document?.uri.toString() ? { armed: { chain: armed.chain, phase: armed.phase } } : {};
		this.post({ type: 'parts', live: this.document ? liveChains(lf(this.document.getText())) : [], ...mine });
	}

	/** M or S of a member of a stack: `.hush()` on it, or on the other members (`memberToggleEdits`). One undo step. */
	async toggleMember(member: number, button: 'mute' | 'solo'): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		await this.writeAll(document, text, memberToggleEdits(text, member, button));
	}

	/** The stack groups of the song in front and what the page drew of them. For the integration test. */
	stacksState(): { stacks: MixerModel['stacks']; members: (MixerModel['members'][number] & { text: string })[]; page?: Extract<FromMixer, { type: 'state' }>['groups'] } {
		const text = this.document ? lf(this.document.getText()) : '';
		return {
			stacks: this.model?.stacks ?? [],
			members: (this.model?.members ?? []).map((m) => ({ ...m, text: text.slice(m.from, m.to) })),
			page: this.lastState?.groups,
		};
	}

	/** Unfolds the named groups and waits for the page to report them. For the integration test. */
	async showGroups(open: string[]): Promise<void> {
		this.lastState = undefined;
		for (let i = 0; i < 20; i++) {
			this.post({ type: 'groups', open });
			await new Promise((resolve) => setTimeout(resolve, 200));
			if (this.lastState) break;
		}
	}

	/** Puts the cursor of the editor on a chain, as a click on its name does. For the integration test. */
	revealChain(chain: number): void {
		const target = this.model?.chains[chain];
		if (target && this.document) this.actions.reveal(this.document, target.from);
	}

	/** A cable dropped (`to`) or pulled off onto nothing (`orbit`), as the page sends it. For the integration test. */
	async cable(from: number, drop: { to: number; move?: number } | { orbit: number }): Promise<void> {
		await this.edit('to' in drop ? { type: 'duck', from, to: drop.to, move: drop.move } : { type: 'unduck', from, orbit: drop.orbit });
	}

	/** The BPM box: `setcpm(<bpm>/4)` written, or taken out for Strudel's default. Heard at once when playing. */
	async setTempo(bpm: number | undefined): Promise<void> {
		await this.editSong({ type: 'tempo', bpm });
	}

	/** The BPM box, the scale control or the Bars field of Music Controls, read from the text as it is now. */
	private async editSong(message: SongControl): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		await this.writeAll(document, text, controlEdits(text, message));
	}

	/**
	 * A slider moved live (a drag in the editor, a knob). The model is read again only 300 ms
	 * after the last change of the text, and a turning knob writes every 150 ms, so without
	 * this the fader waited until the knob stopped.
	 */
	sliderLive(document: vscode.TextDocument, from: number, value: number): void {
		if (document !== this.document) return;
		const slider = this.model?.sliders.find((s) => s.from === from);
		if (slider) this.recent.set(slider.index, { value, at: Date.now() });
		if (this.seen()) this.post({ type: 'sliderLive', from, value });
	}

	/** Where a knob that waits for pickup is: a dim second handle on its fader. */
	knobGhost(document: vscode.TextDocument, from: number, value: number | undefined): void {
		if (document === this.document) this.post({ type: 'knobGhost', from, value });
	}

	/** Which slider of the song waits for a CC: its knob button is red. */
	knobLearning(document: vscode.TextDocument, from: number | undefined): void {
		if (document === this.document) this.post({ type: 'knobLearning', from });
	}

	/** The waves of the scopes of a song, passed on when it is the song the Mixer shows. */
	setScopes(document: vscode.TextDocument, scopes: ScopeFrame[]): void {
		if (document !== this.document || !this.seen()) return;
		const line = this.scopes.add(scopes, Date.now());
		this.post({ type: 'scopes', scopes });
		if (line) this.output.appendLine(line);
	}

	/** Says whether a song plays. The Play and Stop buttons show it when it is the song in front. */
	setPlaying(document: vscode.TextDocument, on: boolean): void {
		if (document !== this.document) return;
		this.playing = on;
		if (!on) {
			this.clock = undefined;
			this.post({ type: 'clock' });
		}
		this.post({ type: 'playing', on });
		this.sendControls();
	}
	private playing = false;

	/** One edit of the song, by line and column of its `\n` text, then evaluated if it plays. */
	private async write(document: vscode.TextDocument, text: string, change: { from: number; to: number; insert: string } | undefined): Promise<void> {
		if (change) await this.writeAll(document, text, { edits: [change] });
	}

	/**
	 * Several edits as one, so one undo takes back a cable with the orbit it gave its target.
	 * All offsets are of `text`, as it was read. A refused cable says why in the status bar.
	 */
	private async writeAll(document: vscode.TextDocument, text: string, result: Edits): Promise<void> {
		if (await applyEdits(document, text, result)) this.actions.evaluate(document);
	}

	/** An edit the page asks for (an LFO, a cable, L, a color), as one undo step. Awaited by the integration test. */
	async edit(message: SongEdit): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		await this.writeAll(document, text, this.songEdits(text, message));
	}

	/** The edits a message of the page makes, on `text`. L: `.midiin` on REC IN's port, or taken away. */
	private songEdits(text: string, message: SongEdit): Edits {
		switch (message.type) {
			case 'lfo':
				return lfoEdits(text, message.slider, message.lfo, message.chain);
			case 'lfoEdit':
				return message.lfo ? lfoUpdateEdits(text, message.index, message.lfo) : lfoRemoveEdits(text, message.index);
			case 'duck':
				return duckEdits(text, message.from, message.to, message.move);
			case 'unduck':
				return unduckEdits(text, message.from, message.orbit);
			case 'live':
				return liveEdits(text, message.chain, this.actions.machine?.recordInput.value ?? 'all');
			case 'assignColors':
				return { edits: assignMissingColorEdits(text) };
			case 'setColor': {
				const edit = colorEdit(text, message.chain, message.color);
				return { edits: edit ? [edit] : [] };
			}
		}
	}

	/** For the integration test: the LFOs with their part and text, and what the page drew. */
	lfoState(): {
		lfos: { index: number; chain?: string; call?: string; shape: string; period: number; min: number; max: number; source: string; text: string }[];
		page?: Pick<Extract<FromMixer, { type: 'state' }>, 'macros' | 'macrosMapped' | 'snapshots' | 'snapshotsFilled' | 'lfos'>;
	} {
		const text = this.document ? lf(this.document.getText()) : '';
		const name = (chain: number | undefined) => (chain === undefined ? undefined : this.model?.chains[chain]?.name);
		const state = this.lastState;
		return {
			lfos: this.lfos.map((l) => ({ index: l.index, chain: name(l.chain), call: l.call, shape: l.shape, period: l.period, min: l.min, max: l.max, source: l.source, text: text.slice(l.from, l.to) })),
			page: state && { macros: state.macros, macrosMapped: state.macrosMapped, snapshots: state.snapshots, snapshotsFilled: state.snapshotsFilled, lfos: state.lfos },
		};
	}

	/** Finds the song of the active tab. Anything that is not a song keeps the last one. */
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
		this.model = this.error = undefined;
		this.lfos = [];
		this.recent.clear();
		this.performance.refresh(undefined, true);
		this.actions.frontChanged?.();
		this.playing = this.actions.isPlaying(document);
		this.post({ type: 'playing', on: this.playing });
		this.read();
	}

	private read(): void {
		if (!this.document) return;
		// Read with `\n` line endings, as the editors' offsets are, whatever the file has.
		const result = readChains(lf(this.document.getText()));
		if ('error' in result) {
			// Half typed code. The strips stay as they were, marked as old.
			this.error = result.error;
		} else {
			this.model = result;
			this.error = undefined;
			const text = lf(this.document.getText());
			this.lfos = readLfos(text);
		}
		this.send();
	}

	private send(): void {
		const song = this.document?.uri.path.split('/').pop();
		this.post({ type: 'model', song, model: this.model, error: this.error, lfos: this.lfos });
		// The names of the sliders come with the model.
		this.performance.refresh(this.model);
		this.sendControls();
		this.sendParts();
	}

	post(message: ToMixer): void {
		void this.webview?.postMessage(message);
	}
}
