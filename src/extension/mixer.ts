import * as vscode from 'vscode';
import { assignMissingColorEdits, colorEdit, duckEdits, type Edits, gainEdit, labelEdit, memberToggleEdits, type MixerModel, readChains, scopeEdit, tempoEdit, unduckEdits } from '../shared/chains';
import { type ClockSnapshot, type ControlsState, type FromControls, parseArrangement, type TransportAction } from '../shared/controls';
import { removeKnobEdits } from '../shared/knob';
import { sliderKeys } from '../shared/automation';
import { type LfoInCode, lfoEdits, lfoRemoveEdits, lfoUpdateEdits, readLfos } from '../shared/lfo';
import { editMapping, emptyPerformance, macroMoves, morphValues, readPerformance, sameValues, type SliderRange, type SongPerformance, sliderText, toggleMapping, writePerformance } from '../shared/macros';
import { epochNow, type MidiOut } from '../shared/midi';
import type { FromMixer, MixerRouting, MixerViewMode, ToMixer } from '../shared/mixer';
import { deviceKey, midiDevices, type MidiRoute, midiRouteEdits, readMidiRoutes, retuneEdits, unmidiEdits } from '../shared/midiRoutes';
import { diffText, type ScopeFrame } from '../shared/protocol';
import { lf, lineColumn } from '../shared/sync';
import { UndoStack } from '../shared/undo';
import { setPage, type Surface } from './surface';

export interface MixerActions {
	/** Puts the cursor at an offset of a song, in whichever editor shows it. */
	reveal(document: vscode.TextDocument, offset: number): void;
	/**
	 * Gives a slider move to the engine that has the song open, which changes the sound
	 * and writes the number. False when no engine has it: then the Mixer writes the code.
	 */
	moveSlider(document: vscode.TextDocument, index: number, from: number | undefined, value: string): boolean;
	/** Evaluates the song again when it is playing, so a mute or solo is heard at once. */
	evaluate(document: vscode.TextDocument): void;
	/** MIDI learn for the slider whose number starts at `from`. */
	learnKnob(document: vscode.TextDocument, from: number): Promise<void>;
	/** Plays, stops, records or renders the song, as the buttons of Music Controls ask. */
	transport(document: vscode.TextDocument, action: Exclude<TransportAction, 'undo' | 'redo'>): void;
	isPlaying(document: vscode.TextDocument): boolean;
	/** Record is on, or a render is being made, for the song. */
	busy(document: vscode.TextDocument): { recording: boolean; rendering: boolean };
	/** What Music Controls show changed. */
	controls(state: ControlsState): void;
	/** Master safety limiter toggled in Controls. */
	setLimiter?(on: boolean): void;
	/** Whether the Master safety limiter is currently enabled. */
	limiterEnabled?(): boolean;
	/** Whether the active document currently has an evaluation error. */
	hasError?(document: vscode.TextDocument): boolean;
	/** Seeks the active document's playing engine to `cycle`. */
	seek?(document: vscode.TextDocument, cycle: number): void;
	/** A Browser item was dropped onto the Mixer to append as a new chain. */
	dropItem?(document: vscode.TextDocument, info: { id?: string; index?: number; text?: string }): Promise<void>;
	/** The pointer came into the Mixer's strips: the drop relay of the Browser decides whether it was a drop. */
	pointerEntered?(document: vscode.TextDocument): void;
	/** Record Automation or Re-enable Automation, from Music Controls. */
	automation?(document: vscode.TextDocument | undefined, action: 'record' | 'reenable'): void;
	/** What the automation buttons of Music Controls show for a song. */
	automationState?(document: vscode.TextDocument | undefined): { armed: boolean; overridden: boolean };
	/** A song's macros and snapshots as the project file (`strdltn.index.json`) holds them, by its path. */
	songEntry?(song: string): unknown;
	/** Keeps them there; undefined takes the song out of the file. */
	setSongEntry?(song: string, entry: object | undefined): Promise<void>;
}

/** How long after the last change the macros and snapshots are written to the project file: a turning knob changes it every frame. */
const SAVE_PAUSE = 400;

/** A live value of a slider is trusted over the number in the code this long: the code is written 150 ms after a move. */
const LIVE_FOR = 3000;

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
	/** Scope frames passed on, and how many scopes the last one had. For the integration test. */
	private scopeFrames = 0;
	private lastScopes = 0;
	private scopePeak = 0;
	private scopeLogged = 0;
	private scopeFramesLogged = 0;
	/** How many pages have said `ready`. A move between dock and float that keeps its page does not count up. */
	pages = 0;
	/** Per-document undo/redo stacks for the Undo and Redo buttons of Music Controls. */
	private readonly history = new Map<string, UndoStack>();
	private applyingHistory = false;

	/** The `.midi(...)` routes and the LFOs of the model, read with it. */
	private routes: MidiRoute[] = [];
	private lfos: LfoInCode[] = [];
	/**
	 * Device strips added with `+ device`, or that had a cable once, for the window's session: a strip the code does not
	 * use yet stays until the window closes, so a cable can be pulled off and plugged back.
	 */
	private readonly addedDevices: { port: string; channel: number }[] = [];
	private midiPorts: string[] = [];
	/** Desktop VS Code: the extension host runs on the user's machine and reaches its MIDI ports. */
	private readonly midiAvailable = !vscode.env.remoteName;
	/** Note ons sent per device strip (`port#channel`) since the window opened. For the integration test. */
	private readonly midiNotes = new Map<string, number>();
	/** The macros and snapshots of the song in front. */
	private performance: SongPerformance = emptyPerformance();
	private saveTimer?: ReturnType<typeof setTimeout>;
	private saving?: Promise<void>;
	/** The last value of each slider moved live, by index, with when: newer than the number in the code for a moment. */
	private readonly recent = new Map<number, { value: number; at: number }>();
	/** Where the morph started and what it wrote last, so a drag of the control stays linear. */
	private morphState?: { slot: number; base: Record<string, number>; wrote: Record<string, number>; amount: number };
	/** The view the page shows, as it reported last. */
	private view?: MixerViewMode;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: MixerActions,
	) {
		context.subscriptions.push(
			vscode.window.tabGroups.onDidChangeTabs(() => this.follow()),
			vscode.window.tabGroups.onDidChangeTabGroups(() => this.follow()),
			vscode.window.onDidChangeActiveTextEditor(() => this.follow()),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.document !== this.document) return;
				if (!this.applyingHistory) {
					const reason =
						event.reason === vscode.TextDocumentChangeReason.Undo
							? 'undo'
							: event.reason === vscode.TextDocumentChangeReason.Redo
								? 'redo'
								: undefined;
					if (this.stackOf(event.document).record(lf(event.document.getText()), { reason })) this.sendControls();
				}
				clearTimeout(this.timer);
				this.timer = setTimeout(() => this.read(), PAUSE);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => {
				this.history.delete(document.uri.toString());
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
		const listener = webview.onDidReceiveMessage((message: FromMixer) => this.handle(message));
		return new vscode.Disposable(() => {
			listener.dispose();
			if (this.webview === webview) this.webview = undefined;
		});
	}

	/** The model of the song in front, as the parser read it last. For the integration test. */
	/** For the test: the last meter reading of each chain, left and right in dBFS. */
	private readonly meterPeaks: Record<string, [number | null, number | null]> = {};

	current(): { song?: string; model?: MixerModel; error?: string; state?: Extract<FromMixer, { type: 'state' }>; pages: number; scopeFrames: number; lastScopes: number; meterPeaks: Record<string, [number | null, number | null]> } {
		return { song: this.document && vscode.workspace.asRelativePath(this.document.uri), model: this.model, error: this.error, state: this.lastState, pages: this.pages, scopeFrames: this.scopeFrames, lastScopes: this.lastScopes, meterPeaks: { ...this.meterPeaks } };
	}

	/** A message as the Mixer's page would send it. For the integration test. */
	receive(message: FromMixer): void {
		this.handle(message);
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
	 * Music Controls, at the top of the Library view, act on the song the Mixer shows: its
	 * Play, Stop and BPM come here (from the Browser's host) and its state goes back through
	 * `actions.controls`.
	 */
	control(message: FromControls): void {
		if (message.type === 'tempo') return void this.setTempo(message.bpm);
		if (message.type === 'limiter') {
			this.actions.setLimiter?.(message.on);
			this.sendControls();
			return;
		}
		if (message.type === 'automation') return this.actions.automation?.(this.document, message.action);
		if (message.type === 'seek') {
			if (this.document) this.actions.seek?.(this.document, message.cycle);
			return;
		}
		if (!this.document) return;
		if (message.action === 'undo' || message.action === 'redo') return void this.stepHistory(message.action);
		this.actions.transport(this.document, message.action);
	}

	/**
	 * A sound hot-swap starts or ends: its steps make one stop of the Undo of Music Controls, and a swap that ends where
	 * it began (Escape) leaves none (UndoStack.beginGroup).
	 */
	undoGroup(document: vscode.TextDocument, on: boolean): void {
		const stack = this.stackOf(document);
		if (on) stack.beginGroup();
		else stack.endGroup();
		this.sendControls();
	}

	/** How many Undo steps Music Controls hold for a song. For the integration test. */
	undoDepth(document: vscode.TextDocument): number {
		return this.history.get(document.uri.toString())?.depth() ?? 0;
	}

	private stackOf(document: vscode.TextDocument): UndoStack {
		const key = document.uri.toString();
		let stack = this.history.get(key);
		if (!stack) {
			stack = new UndoStack();
			stack.seed(lf(document.getText()));
			this.history.set(key, stack);
		}
		return stack;
	}

	/** Undoes or redoes one edit on the song in front, without stealing focus from the Browser. */
	private async stepHistory(direction: 'undo' | 'redo'): Promise<void> {
		const document = this.document;
		if (!document) return;
		const stack = this.stackOf(document);
		const target = direction === 'undo' ? stack.undo() : stack.redo();
		if (target === undefined) return this.sendControls();
		const current = lf(document.getText());
		const change = diffText(current, target);
		if (change) {
			const from = lineColumn(current, change.from);
			const to = lineColumn(current, change.to);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
			this.applyingHistory = true;
			try {
				if (await vscode.workspace.applyEdit(edit)) {
					if (!('error' in readChains(target))) this.actions.evaluate(document);
				}
			} finally {
				this.applyingHistory = false;
			}
		}
		this.sendControls();
	}

	/** Latest scheduler clock snapshot of the active song for the Browser Transport HUD. */
	private clock?: ClockSnapshot;

	setClock(document: vscode.TextDocument, clock: ClockSnapshot): void {
		if (document !== this.document) return;
		this.clock = clock;
		this.sendControls();
		this.post({ type: 'clock', clock });
	}

	private arrangementCache?: { uri: string; version: number; value: ReturnType<typeof parseArrangement> };

	/**
	 * The song's arrangement, parsed once per version of the document. The clock comes every
	 * 400 ms while a song plays, and each one parsed the whole song with acorn again.
	 */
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
		const stack = this.document ? this.stackOf(this.document) : undefined;
		const arrangement = this.document ? this.arrangementOf(this.document) : { sections: [] };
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
			lengthCycles: arrangement.lengthCycles,
			sections: arrangement.sections,
			limiter: this.actions.limiterEnabled?.() ?? false,
			automation: this.actions.automationState?.(this.document),
		};
		this.actions.controls(this.lastControls);
	}

	private handle(message: FromMixer): void {
		switch (message.type) {
			case 'ready':
				this.pages++;
				this.send();
				this.post({ type: 'playing', on: this.playing });
				// A page made by a move between dock and float starts with every strip folded.
				if (this.unfolded) this.post({ type: 'show', unfold: this.unfolded });
				return;
			case 'reveal': {
				const chain = this.model?.chains[message.chain];
				if (chain && this.document) this.actions.reveal(this.document, chain.from);
				return;
			}
			case 'slider':
				return this.moveSlider(message.index, message.value);
			case 'unmapKnobs': {
				if (!this.document) return;
				const text = lf(this.document.getText());
				return void this.writeAll(this.document, text, { edits: removeKnobEdits(text) });
			}
			case 'knob': {
				const slider = this.model?.sliders[message.index];
				if (this.document && slider) void this.actions.learnKnob(this.document, slider.from);
				return;
			}
			case 'toggle':
				return void this.toggle(message.chain, message.button);
			case 'member':
				return void this.toggleMember(message.member, message.button);
			case 'setColor': {
				if (!this.document) return;
				const text = lf(this.document.getText());
				return void this.write(this.document, text, colorEdit(text, message.chain, message.color));
			}
			case 'assignColors': {
				if (!this.document) return;
				const text = lf(this.document.getText());
				return void this.writeAll(this.document, text, { edits: assignMissingColorEdits(text) });
			}
			case 'duck':
			case 'unduck':
				return void this.handleAsync(message);
			case 'dropItem':
				if (this.document) void this.actions.dropItem?.(this.document, message);
				return;
			case 'pointerEnter':
				if (this.document && message.onStrips) this.actions.pointerEntered?.(this.document);
				return;
			case 'midiRoute':
			case 'unmidi':
			case 'midiRetune':
			case 'lfo':
			case 'lfoEdit':
				return void this.editAsync(message);
			case 'midiDevice':
				return this.device(message.port, message.channel, message.remove);
			case 'macro':
				return this.turnMacro(message.macro, message.value);
			case 'macroMap':
				return this.mapMacro(message.macro, message.slider);
			case 'macroEdit':
				return this.editMacro(message.macro, message);
			case 'snapshot':
				return this.snapshot(message.slot, message.action);
			case 'morph':
				return this.morph(message.slot, message.amount);
			case 'state':
				this.lastState = message;
				if (message.view) this.view = message.view;
				if (message.strips.length) this.unfolded = message.strips.filter((strip) => strip.unfolded).map((strip) => strip.name);
				return;
			case 'log':
				this.output.appendLine(`mixer: ${message.message}`);
				return;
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
	 * M or S clicked: the label of the chain gets or loses `_` or `S` (decision 5 of
	 * doc/DAW-PLAN.md). G clicked: the chain gets or loses its `.gain(slider(...))`. Read from the text as it is now, written into the document, which
	 * the editor follows like any edit from outside. A song that plays is evaluated again
	 * at once, as Live mutes at once.
	 */
	async toggle(chain: number, button: 'mute' | 'solo' | 'gain' | 'scope'): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		await this.write(document, text, button === 'gain' ? gainEdit(text, chain) : button === 'scope' ? scopeEdit(text, chain) : labelEdit(text, chain, button));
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
		await this.handleAsync('to' in drop ? { type: 'duck', from, to: drop.to, move: drop.move } : { type: 'unduck', from, orbit: drop.orbit });
	}

	/** The BPM box: `setcpm(<bpm>/4)` written, or taken out for Strudel's default. Heard at once when playing. */
	async setTempo(bpm: number | undefined): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		await this.write(document, text, tempoEdit(text, bpm));
	}

	/**
	 * A slider moved live (a drag in the editor, a knob). The model is read again only 300 ms
	 * after the last change of the text, and a turning knob writes every 150 ms, so without
	 * this the fader waited until the knob stopped (seen by the maintainer on 2026-11-22).
	 */
	sliderLive(document: vscode.TextDocument, from: number, value: number): void {
		if (document !== this.document) return;
		const slider = this.model?.sliders.find((s) => s.from === from);
		if (slider) this.recent.set(slider.index, { value, at: Date.now() });
		this.post({ type: 'sliderLive', from, value });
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
		if (document !== this.document) return;
		this.scopeFrames++;
		this.lastScopes = scopes.length;
		for (const scope of scopes) if (scope.peak) this.meterPeaks[scope.chain] = scope.peak;
		this.scopePeak = Math.max(this.scopePeak, ...scopes.map((scope) => scope.level));
		this.post({ type: 'scopes', scopes });
		// Once every 2 seconds in Output > strdltn: how many frames came and their peak, so a
		// flat scope can be told apart from one that gets no data. An investigation aid.
		const now = Date.now();
		if (now - this.scopeLogged > 2000) {
			this.output.appendLine(`mixer: levels ${this.scopeFrames - this.scopeFramesLogged} frames in 2 s, chains ${scopes.map((scope) => scope.chain || '(song)').join(' ')}, peak ${this.scopePeak.toFixed(3)}`);
			this.scopeLogged = now;
			this.scopeFramesLogged = this.scopeFrames;
			this.scopePeak = 0;
		}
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

	private async handleAsync(message: Extract<FromMixer, { type: 'duck' | 'unduck' }>): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		const result = message.type === 'duck' ? duckEdits(text, message.from, message.to, message.move) : unduckEdits(text, message.from, message.orbit);
		await this.writeAll(document, text, result);
	}

	/** One edit of the song, by line and column of its `\n` text, then evaluated if it plays. */
	private async write(document: vscode.TextDocument, text: string, change: { from: number; to: number; insert: string } | undefined): Promise<void> {
		if (change) await this.writeAll(document, text, { edits: [change] });
	}

	/**
	 * Several edits as one, so one undo takes back a cable with the orbit it gave its target.
	 * All offsets are of `text`, as it was read. A refused cable says why in the status bar.
	 */
	private async writeAll(document: vscode.TextDocument, text: string, result: Edits): Promise<void> {
		if ('refused' in result) return void vscode.window.setStatusBarMessage(`strdltn: ${result.refused}`, 5000);
		if (!result.edits.length) return;
		const edit = new vscode.WorkspaceEdit();
		for (const change of result.edits) {
			const from = lineColumn(text, change.from);
			const to = lineColumn(text, change.to);
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		}
		if (await vscode.workspace.applyEdit(edit)) this.actions.evaluate(document);
	}

	// ---- MIDI routing ------------------------------------------------------------------------

	/** What the MIDI strips and LFO chips are drawn from. */
	private routing(): MixerRouting {
		return { routes: this.routes, devices: midiDevices(this.routes, this.addedDevices), lfos: this.lfos, ports: this.midiPorts, midiAvailable: this.midiAvailable };
	}

	/** The MIDI outputs of this machine changed: `+ device` offers them. */
	setMidiPorts(outputs: string[]): void {
		this.midiPorts = outputs;
		this.send();
	}

	private remember(port: string, channel: number): void {
		if (!this.addedDevices.some((d) => d.port === port && d.channel === channel)) this.addedDevices.push({ port, channel });
	}

	/** `+ device` adds a strip; `remove` takes a strip no part uses away again. */
	device(port: string, channel: number, remove?: boolean): void {
		const at = this.addedDevices.findIndex((d) => d.port === port && d.channel === channel);
		if (remove) {
			if (at >= 0) this.addedDevices.splice(at, 1);
		} else if (Number.isInteger(channel) && channel >= 1 && channel <= 16) this.remember(port, channel);
		this.send();
	}

	/**
	 * Notes a song sent. Each note on flashes the LED of its strip when it is heard: the engine sends events about 100 ms
	 * before they are due (`at`, host clock), and the LED waits for that.
	 */
	midiActivity(events: MidiOut[]): void {
		const due = new Map<number, Set<string>>();
		for (const event of events) {
			const [status, , velocity] = event.bytes;
			if ((status & 0xf0) !== 0x90 || !velocity) continue;
			const key = deviceKey(event.port === undefined ? '' : String(event.port), (status & 15) + 1);
			this.midiNotes.set(key, (this.midiNotes.get(key) ?? 0) + 1);
			const wait = Math.max(0, Math.round(event.at - epochNow()));
			const group = due.get(wait) ?? new Set<string>();
			group.add(key);
			due.set(wait, group);
		}
		for (const [wait, keys] of due) setTimeout(() => this.post({ type: 'midiActivity', keys: [...keys] }), wait);
	}

	/** Cable, LFO and channel edits, read from the text as it is now and written as one undo step. */
	private async editAsync(message: Extract<FromMixer, { type: 'midiRoute' | 'unmidi' | 'midiRetune' | 'lfo' | 'lfoEdit' }>): Promise<void> {
		const document = this.document;
		if (!document) return;
		const text = lf(document.getText());
		switch (message.type) {
			case 'midiRoute': {
				// The strip it came from stays, so the cable can be plugged back.
				const old = (readMidiRoutes(text) ?? []).find((r) => r.chain === message.chain);
				if (old?.port !== undefined && old.channel !== undefined) this.remember(old.port, old.channel);
				this.remember(message.port, message.channel);
				return this.writeAll(document, text, midiRouteEdits(text, message.chain, message.port, message.channel));
			}
			case 'unmidi': {
				const old = (readMidiRoutes(text) ?? []).find((r) => r.chain === message.chain);
				if (old?.port !== undefined && old.channel !== undefined) this.remember(old.port, old.channel);
				return this.writeAll(document, text, unmidiEdits(text, message.chain));
			}
			case 'midiRetune': {
				const at = this.addedDevices.findIndex((d) => d.port === message.port && d.channel === message.from);
				if (at >= 0) this.addedDevices.splice(at, 1);
				this.remember(message.port, message.to);
				await this.writeAll(document, text, retuneEdits(text, message.port, message.from, message.to));
				return this.send();
			}
			case 'lfo':
				return this.writeAll(document, text, lfoEdits(text, message.slider, message.lfo, message.chain));
			case 'lfoEdit':
				return this.writeAll(document, text, message.lfo ? lfoUpdateEdits(text, message.index, message.lfo) : lfoRemoveEdits(text, message.index));
		}
	}

	/** For the integration test: the routes with their part's line, the strips, the LFOs, and what the page drew. */
	routingState(): {
		view?: MixerViewMode;
		midiAvailable: boolean;
		ports: string[];
		routes: { chain: number; name?: string; port?: string; channel?: number; line?: string }[];
		devices: { key: string; port: string; channel: number; chains: string[]; inCode: boolean; notes: number }[];
		lfos: { index: number; chain?: string; call?: string; shape: string; period: number; min: number; max: number; source: string; text: string }[];
		page?: Pick<Extract<FromMixer, { type: 'state' }>, 'view' | 'devices' | 'midiCables' | 'midiNote' | 'macros' | 'macrosMapped' | 'snapshots' | 'snapshotsFilled' | 'lfos'>;
	} {
		const text = this.document ? lf(this.document.getText()) : '';
		const name = (chain: number | undefined) => (chain === undefined ? undefined : this.model?.chains[chain]?.name);
		const lineOf = (chain: number) => {
			const part = this.model?.chains[chain];
			return part && text.slice(part.from, part.to);
		};
		const state = this.lastState;
		return {
			view: this.view,
			midiAvailable: this.midiAvailable,
			ports: this.midiPorts,
			routes: this.routes.map((r) => ({ ...r, name: name(r.chain), line: lineOf(r.chain) })),
			devices: midiDevices(this.routes, this.addedDevices).map((d) => ({ key: d.key, port: d.port, channel: d.channel, chains: d.chains.map((c) => name(c) ?? String(c)), inCode: d.inCode, notes: this.midiNotes.get(d.key) ?? 0 })),
			lfos: this.lfos.map((l) => ({ index: l.index, chain: name(l.chain), call: l.call, shape: l.shape, period: l.period, min: l.min, max: l.max, source: l.source, text: text.slice(l.from, l.to) })),
			page: state && { view: state.view, devices: state.devices, midiCables: state.midiCables, midiNote: state.midiNote, macros: state.macros, macrosMapped: state.macrosMapped, snapshots: state.snapshots, snapshotsFilled: state.snapshotsFilled, lfos: state.lfos },
		};
	}

	/** Switches the page to a view and returns what it reports once it shows it. For the integration test. */
	async showView(view: MixerViewMode): Promise<Extract<FromMixer, { type: 'state' }> | undefined> {
		for (let i = 0; i < 30; i++) {
			this.post({ type: 'view', view });
			await new Promise((resolve) => setTimeout(resolve, 200));
			if (this.lastState?.view === view) break;
		}
		return this.lastState;
	}

	/** A message as the page would send it, and the edit it makes, awaited. For the integration test. */
	async edit(message: Extract<FromMixer, { type: 'midiRoute' | 'unmidi' | 'midiRetune' | 'lfo' | 'lfoEdit' }>): Promise<void> {
		await this.editAsync(message);
	}

	// ---- macros and snapshots ----------------------------------------------------------------

	private songPath(): string | undefined {
		return this.document && vscode.workspace.asRelativePath(this.document.uri, false);
	}

	private loadPerformance(): void {
		const song = this.songPath();
		this.performance = readPerformance(song ? this.actions.songEntry?.(song) : undefined);
		this.sendPerformance();
	}

	/** The project file changed (git, a hand edit, our own write): read the song's entry again, unless a write waits. */
	reloadPerformance(): void {
		if (this.saveTimer) return;
		this.loadPerformance();
	}

	private sendPerformance(): void {
		const model = this.model;
		const morph = this.morphState && { slot: this.morphState.slot, amount: this.morphState.amount };
		this.post({ type: 'performance', performance: this.performance, keys: model ? sliderKeys(model) : [], morph });
	}

	private scheduleSave(): void {
		const song = this.songPath();
		if (!song) return;
		clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => {
			this.saveTimer = undefined;
			this.saving = this.actions.setSongEntry?.(song, writePerformance(this.performance));
		}, SAVE_PAUSE);
	}

	/** Every slider of the song as it is now: its name, range and index, read from the text. */
	private sliderRanges(): (SliderRange & { index: number })[] {
		if (!this.document) return [];
		const model = readChains(lf(this.document.getText()));
		if ('error' in model) return [];
		const keys = sliderKeys(model);
		return model.sliders.map((s, i) => ({ key: keys[i], min: s.min, max: s.max, step: s.step, index: s.index }));
	}

	/** The value of every slider by name: a live move of the last moments, else the number in the code. */
	currentValues(): Record<string, number> {
		if (!this.document) return {};
		const model = readChains(lf(this.document.getText()));
		if ('error' in model) return {};
		const keys = sliderKeys(model);
		const now = Date.now();
		return Object.fromEntries(
			model.sliders.map((s, i) => {
				const live = this.recent.get(s.index);
				return [keys[i], live && now - live.at < LIVE_FOR ? live.value : s.value];
			}),
		);
	}

	/** Moves sliders by name through the path of a fader, so the engine, the inline sliders and automation recording see them. */
	private moveByKey(moves: { key: string; value: string }[]): void {
		const ranges = this.sliderRanges();
		for (const move of moves) {
			const slider = ranges.find((r) => r.key === move.key);
			if (slider) this.moveSlider(slider.index, move.value);
		}
	}

	turnMacro(macro: number, value: number): void {
		const target = this.performance.macros[macro];
		if (!target || !Number.isFinite(value)) return;
		target.value = Math.max(0, Math.min(1, value));
		this.moveByKey(macroMoves(target, target.value, this.sliderRanges()));
		this.scheduleSave();
	}

	mapMacro(macro: number, slider: number): void {
		const target = this.performance.macros[macro];
		const range = this.sliderRanges().find((r) => r.index === slider);
		if (!target || !range) return;
		this.performance.macros[macro] = toggleMapping(target, range);
		this.scheduleSave();
		this.sendPerformance();
	}

	editMacro(macro: number, change: { key?: string; min?: number; max?: number; remove?: boolean; name?: string }): void {
		const target = this.performance.macros[macro];
		if (!target) return;
		let next = change.key === undefined ? target : editMapping(target, change.key, change);
		if (change.name !== undefined) next = { ...next, name: change.name.trim() || `Macro ${macro + 1}` };
		this.performance.macros[macro] = next;
		this.scheduleSave();
		this.sendPerformance();
	}

	snapshot(slot: number, action: 'store' | 'recall' | 'clear'): void {
		if (slot < 0 || slot >= this.performance.snapshots.length) return;
		if (action === 'store') this.performance.snapshots[slot] = { values: this.currentValues() };
		else if (action === 'clear') this.performance.snapshots[slot] = null;
		else {
			const snapshot = this.performance.snapshots[slot];
			if (!snapshot) return;
			const ranges = this.sliderRanges();
			this.moveByKey(Object.entries(snapshot.values).flatMap(([key, value]) => {
				const range = ranges.find((r) => r.key === key);
				return range ? [{ key, value: sliderText(value, range) }] : [];
			}));
		}
		this.morphState = undefined;
		if (action !== 'recall') this.scheduleSave();
		this.sendPerformance();
	}

	/**
	 * Morph toward snapshot `slot`. It starts from the sliders as they are, and keeps that start while the control is
	 * dragged; when something else moved a slider since its last step, it starts again from there.
	 */
	morph(slot: number, amount: number): void {
		const snapshot = this.performance.snapshots[slot];
		if (!snapshot || !Number.isFinite(amount)) return;
		const now = this.currentValues();
		const state = this.morphState;
		if (!state || state.slot !== slot || !sameValues(now, state.wrote, 1e-4)) this.morphState = { slot, base: now, wrote: now, amount: 0 };
		const morph = this.morphState!;
		const ranges = this.sliderRanges();
		const moves = Object.entries(morphValues(morph.base, snapshot, amount)).flatMap(([key, value]) => {
			const range = ranges.find((r) => r.key === key);
			return range ? [{ key, value: sliderText(value, range) }] : [];
		});
		this.moveByKey(moves);
		morph.wrote = { ...morph.wrote, ...Object.fromEntries(moves.map((m) => [m.key, Number(m.value)])) };
		morph.amount = Math.max(0, Math.min(1, amount));
	}

	/** For the integration test: the song's macros and snapshots, the slider values by name, and the entry as written. */
	async performanceState(): Promise<{ song?: string; macros: SongPerformance['macros']; snapshots: SongPerformance['snapshots']; values: Record<string, number>; keys: string[]; stored: unknown }> {
		await this.settled();
		const song = this.songPath();
		return {
			song,
			macros: this.performance.macros,
			snapshots: this.performance.snapshots,
			values: this.currentValues(),
			keys: this.sliderRanges().map((r) => r.key),
			stored: song ? this.actions.songEntry?.(song) : undefined,
		};
	}

	/** Waits for a write of the project file that waits or runs. */
	private async settled(): Promise<void> {
		for (let i = 0; i < 20 && this.saveTimer; i++) await new Promise((resolve) => setTimeout(resolve, 100));
		await this.saving;
	}

	/** Takes the song in front out of the project file. For the integration test, which cleans up after itself. */
	async forgetPerformance(): Promise<void> {
		await this.settled();
		const song = this.songPath();
		this.performance = emptyPerformance();
		this.morphState = undefined;
		if (song) await this.actions.setSongEntry?.(song, undefined);
		this.sendPerformance();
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
		this.routes = [];
		this.lfos = [];
		this.recent.clear();
		this.morphState = undefined;
		this.loadPerformance();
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
			this.routes = readMidiRoutes(text) ?? this.routes;
			this.lfos = readLfos(text);
		}
		this.send();
	}

	private send(): void {
		const song = this.document?.uri.path.split('/').pop();
		this.post({ type: 'model', song, model: this.model, error: this.error, routing: this.routing() });
		// The names of the sliders come with the model.
		this.sendPerformance();
		this.sendControls();
	}

	private post(message: ToMixer): void {
		void this.webview?.postMessage(message);
	}
}
