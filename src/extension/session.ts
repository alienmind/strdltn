import * as vscode from 'vscode';
import { DocumentWrites, lf, lineColumn, SyncHost, type SyncUpdate } from '../shared/sync';
import { type ClipHap, type EditorAction, type EngineState, type FromWebview, type Mode, type ScopeFrame, type SoundInfo, type ToWebview, type TutorialView } from '../shared/protocol';
import type { HudPlace, TutorialAction, TutorialHud } from '../shared/tutorial';
import { findPackSources } from '../shared/packs';
import type { PackCache } from './packs';
import { findFirmwareUrls, type FirmwareCacheMap } from '../shared/firmware';
import { type FirmwareCache, scanFirmware } from './firmware';
import { scanSamples } from './samples';
import { editorSettings } from './editorSettings';
import { isMidiMessage, type MidiBridge } from './midi';
import type { InsertArgument } from '../shared/context';
import type { ActivityReport, FromArrangement, ToArrangement } from '../shared/arrangement';
import type { DeviceInfo, DeviceRequest } from '../shared/devices';
import type { SessionSurface } from './visuals';
import type { ClipLaunchView } from '../shared/clipLaunch';
import type { PageMode } from '../shared/viewHistory';
import type { FunctionDoc } from '../shared/catalog';
import { Answers } from '../shared/answers';
import type { FromClipPopup, ToClipPopup } from '../shared/clipView';

/** What a session needs from the extension, and what it tells it. */
export interface SessionHost {
	output: vscode.OutputChannel;
	packs: PackCache;
	firmwareCache: FirmwareCache;
	midi: MidiBridge;
	/** Evaluation errors go here, so they show in the Problems view and as squiggles in the native editor. */
	diagnostics: vscode.DiagnosticCollection;
	onDispose(session: Session): void;
	onSounds(sounds: SoundInfo[]): void;
	/** The waves of the song's inline scopes, for the Mixer. */
	onScopes?(document: vscode.TextDocument, scopes: ScopeFrame[]): void;
	/** MIDI learn for a slider of the song, by where its number starts. */
	onKnobLearn?(document: vscode.TextDocument, from: number | undefined, toggle?: boolean): Promise<void>;
	/** Remove of the MIDI mappings popup: the row names its slider by CC and line, found again in the text as it is now. */
	onMappingRemove?(session: Session, cc: number, line: number): Promise<void>;
	/** M or S line action clicked in the code editor gutter. */
	onToggleChain?(document: vscode.TextDocument, chain: number, button: 'mute' | 'solo'): Promise<void>;
	/** The clip button of a part in the gutter: open its piano roll or step sequencer; `cursor` of the page picks the clip. */
	onOpenClip?(document: vscode.TextDocument, chain: number, cursor?: number): void;
	/** A message of the clip editor popup over the page's viewport. */
	onClipEditor?(session: Session, message: FromClipPopup): void;
	/** The viewport of the page shows the code, the Arrangement or the Session. */
	onViewMode?(session: Session, mode: PageMode): void;
	/** A message of the Arrangement or Session drawn in the page's viewport. */
	onArrangement?(session: Session, message: FromArrangement): void;
	/** A click in a clip's popup went to the code at this offset. */
	onViewJump?(session: Session, offset: number): void;
	/** The reference of a function by its name or a synonym, for the help under the pointer. */
	functionDoc?(name: string): FunctionDoc | undefined;
	/** An evaluation ended, well or not: the clip editors ask the engine again what the part plays. */
	onEvaluated?(session: Session, ok: boolean): void;
	/** The answer to `clipQuery`. */
	onClipHaps?(session: Session, id: number, haps: ClipHap[] | undefined): void;
	/** The answer to `midiQuery`, for Render to .mid. */
	onMidiHaps?(session: Session, answer: Extract<FromWebview, { type: 'midiHaps' }>): void;
	/** A knob that waits for pickup moved, for the Mixer's dim handle. */
	onKnobGhost?(document: vscode.TextDocument, from: number, value: number | undefined): void;
	/** A slider of the song moved live, for the Mixer and for automation. */
	onSliderLive?(document: vscode.TextDocument, from: number, value: number): void;
	/** The engine state, the error or the active tab changed. The status bar follows. */
	onState(session: Session): void;
	/** The firmware copies this engine runs, for the Devices view. */
	onDevices?(session: Session, devices: DeviceInfo[]): void;
	/** A display frame of one of them. */
	onFrame?(session: Session, key: string, px: Uint8Array, values: number[]): void;
	/** The spectrum of the part the Rack's filter curve shows (64 log bands). */
	onSpectrum?(session: Session, chain: string, bins: number[], wave?: number[]): void;
	/** The cursor of the Strudel editor rests at `offset` (of the `\n` text): the Rack follows the part under it. */
	onCaret?(session: Session, offset: number, anchor: number): void;
	/** A recording or a render came back: write it next to the song. */
	onAudio?(session: Session, kind: 'record' | 'render', wav: Uint8Array, info: { seconds: number; peak?: number }): Promise<void>;
	/** An item (from the Browser) or plain text was dropped onto the Strudel editor. */
	onDrop?(document: vscode.TextDocument, offset: number, info: { id?: string; index?: number; text?: string }): Promise<void>;
	/** The pointer came into the editor at `offset`: the drop relay of the Browser decides whether it was a drop. */
	onPointerEnter?(document: vscode.TextDocument, offset: number): void;
	/** Engine asks for the cached `fm1_web.wasm` file so it can emulate `.fwsc` firmwares. */
	onWantEmuWasm?(): Promise<vscode.Uri | undefined>;
	/** Live scheduler clock snapshot while playing, for the Browser Transport HUD. */
	onClock?(document: vscode.TextDocument, clock: { cycle: number; cps: number; at: number }): void;
	/** What each part plays in each bar, after an evaluation, for the Arrangement view. */
	onActivity?(document: vscode.TextDocument, report: ActivityReport): void;
	/** The parts launched by hand from the Session grid changed. */
	onClipLaunches?(document: vscode.TextDocument, launches: ClipLaunchView[]): void;
	/** A launch of a section: queued, landed on its bar, or dropped. */
	onJump?(document: vscode.TextDocument, jump: Omit<Extract<FromWebview, { type: 'jump' }>, 'type'>): void;
	/** Whether a song tab shows the Arrangement or the Session, sent when a webview becomes ready. */
	activityWanted?(): boolean;
	/** Initial Master safety limiter state sent when a webview becomes ready. */
	limiterEnabled?(): boolean;
	/** A VIBE firmware starts in this engine: the files it stored before (`.strdltn/firmware-store/<firmware>/`). */
	onFirmwareStoreRead?(session: Session, firmware: string): Promise<Record<string, Uint8Array>>;
	/** A firmware wrote a stored file, or deleted it (`data` null). */
	onFirmwareStore?(session: Session, firmware: string, name: string, data: Uint8Array | null): void;
	/** The page has its content: a tutorial file gets its HUD now. */
	onReady?(session: Session): void;
	/** A button of the tutorial HUD. */
	onTutorial?(session: Session, action: TutorialAction): void;
	/** The answer to `tutorialQuery`. */
	onTutorialHaps?(session: Session, answer: Extract<FromWebview, { type: 'tutorialHaps' }>): void;
	/** What the tutorial HUD drew. */
	onTutorialView?(session: Session, view: TutorialView): void;
	/** The tutorial HUD was moved or folded. */
	onTutorialPlace?(place: HudPlace): void;
}

/**
 * One webview bound to one text document. The same class backs both layouts: the
 * Strudel editor (a custom editor tab) and the stage (a panel beside the native editor).
 * The document stays the source of truth, which is what gives us save, reload from
 * disk and edits by agents without any code here.
 */
export class Session {
	/** The version and the text (with `\n` line endings) both sides agree on. See src/shared/sync.ts. */
	private sync: SyncHost;
	/** Our writes into the document, which can lag behind `sync`. */
	private writes: DocumentWrites;
	/** True while a write is on its way into the document. */
	private writing = false;
	private playWhenReady = false;
	private readonly disposables: vscode.Disposable[] = [];
	/** False until the webview has its content. */
	ready = false;
	state: EngineState = { started: false, audio: 'suspended', needsClick: false };
	/** The error of the last evaluation. Kept until the next one, also after the squiggle is gone. */
	error: string | undefined;
	get started(): boolean {
		return this.state.started;
	}
	/** Everything the webview logged. Read by the integration test through the extension API. */
	readonly logs: string[] = [];
	/** Record is on in this engine. */
	recording = false;
	/** A render of this song is being made. */
	rendering = false;
	/** Names this engine for the MIDI bridge. */
	private readonly midiId = Math.random().toString(36).slice(2);
	/** When this session's tab was last the active one. Picks the target of a preview or insert. */
	lastActiveAt = Date.now();

	constructor(
		private readonly context: vscode.ExtensionContext,
		readonly document: vscode.TextDocument,
		readonly panel: SessionSurface,
		readonly mode: Mode,
		private readonly host: SessionHost,
	) {
		this.sync = new SyncHost(lf(document.getText()));
		this.writes = new DocumentWrites(this.sync.text);
		const workspaceFolders = (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);
		panel.webview.options = {
			enableScripts: true,
			localResourceRoots: [
				vscode.Uri.joinPath(context.extensionUri, 'dist'),
				vscode.Uri.joinPath(context.globalStorageUri, 'firmware'),
				vscode.Uri.joinPath(document.uri, '..'),
				...workspaceFolders,
			],
		};
		panel.webview.html = this.html();

		this.disposables.push(
			panel.webview.onDidReceiveMessage((message: FromWebview) => this.receive(message)),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.document !== document) return;
				this.documentChanged(event);
			}),
			vscode.workspace.onDidChangeTextDocument((event) => {
				// The squiggle marks a place of the text evaluated; after an edit it would mark something else.
				if (event.document === document && event.contentChanges.length) host.diagnostics.delete(document.uri);
			}),
			// A pack downloaded: the webview plays it from the cache. The cache emptied: the webview goes back to the
			// network, and nothing is downloaded again until the song is opened or edited.
			host.packs.onDidChange((what) => void this.sendPacks(what === 'cached')),
			host.firmwareCache.onDidChange(() => void this.sendFirmwareCache()),
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (!event.affectsConfiguration('strdltn.editor') && !event.affectsConfiguration('editor.fontFamily') && !event.affectsConfiguration('editor.fontSize')) return;
				this.post({ type: 'settings', settings: editorSettings() });
			}),
			panel.onDidChangeViewState(() => {
				if (panel.active) this.lastActiveAt = Date.now();
				host.onState(this);
			}),
		);
		panel.onDidDispose(() => {
			this.disposables.forEach((d) => d.dispose());
			clearTimeout(this.packsTimer);
			host.diagnostics.delete(document.uri);
			host.midi.forget(this.midiId);
			host.onDispose(this);
		});
	}

	/** A request of the Devices view for one of this engine's firmware copies. */
	device(request: DeviceRequest): void {
		this.post({ type: 'device', request });
	}

	preview(name: string, index: number): void {
		this.post({ type: 'preview', name, index });
	}

	/** Moves the slider whose number starts at `from`, as a drag would: the sound changes and the number in the code follows. */
	moveSlider(index: number, from: number | undefined, value: string): void {
		this.post({ type: 'sliderValue', index, from, value });
	}

	/** Puts the cursor of the Strudel editor at an offset and scrolls to it. */
	select(offset: number): void {
		this.post({ type: 'select', offset });
	}

	/** What the page's viewport shows: the code, the Arrangement or the Session. */
	viewMode: PageMode = 'strudel';

	/** Collapse or Expand: every part of the song folds, or everything unfolds. */
	foldParts(fold: boolean): true {
		this.post({ type: 'foldParts', fold });
		return true;
	}

	showMode(mode: PageMode): void {
		this.viewMode = mode;
		this.post({ type: 'viewMode', mode });
		this.host.onViewMode?.(this, mode);
	}

	/** A message of the Arrangement's host for the Arrangement or Session in the page's viewport. */
	arrangement(message: ToArrangement): void {
		this.post({ type: 'arrangement', message });
	}

	/** Which slider of this song waits for a CC, for the red knob button. */
	knobLearning(from: number | undefined): void {
		this.post({ type: 'knobLearning', from });
	}

	/** MIDI learn for the slider at the cursor of the Strudel editor. */
	knobLearn(): void {
		this.post({ type: 'knobLearn' });
	}

	/** A key of VS Code reached our command: CodeMirror runs the action. Logged for the keybinding spike. */
	editorAction(action: EditorAction): void {
		this.host.output.appendLine(`[keys] ${action}: the key reached VS Code, sent to the Strudel editor`);
		this.post({ type: 'editorAction', action });
	}

	/** Inserts at the cursor of the Strudel editor. The change comes back as a normal edit. */
	insert(text: string, bare?: string, argument?: InsertArgument, bank?: string): void {
		this.post({ type: 'insert', text, bare, argument, bank });
	}

	/** Enables or disables the Master safety limiter (`DynamicsCompressorNode`) on this engine. */
	setLimiter(on: boolean): void {
		if (this.ready) this.post({ type: 'limiter', on });
	}

	/** Seeks the running scheduler to `cycle`. */
	seek(cycle: number): void {
		if (this.ready) this.post({ type: 'seek', cycle });
	}

	private activityWanted = false;
	/** The part whose spectrum the Rack wants, by the label its notes carry. */
	private spectrumWanted: string[] = [];

	/** The Racks shown are of parts `chains` (`$lead`, `$#0`): the engine sends their spectrum and wave. Empty stops it. */
	spectrum(chains: string[]): void {
		if (this.spectrumWanted.join('\n') === chains.join('\n')) return;
		this.spectrumWanted = [...chains];
		if (this.ready) this.post({ type: 'spectrum', chains });
	}

	/** A song tab shows the Arrangement or the Session: the engine samples its parts after each evaluation. */
	wantActivity(on: boolean): void {
		if (this.activityWanted === on) return;
		this.activityWanted = on;
		if (this.ready) this.post({ type: 'activity', on });
	}

	private readonly cursors = new Answers<number>();

	/** Where the cursor of the Strudel editor is, as an offset of the text with `\n` line endings. Undefined before the page is ready or without an answer in 2 s. */
	askCursor(): Promise<number | undefined> {
		return this.cursors.ask((id) => {
			if (this.ready) this.post({ type: 'askCursor', id });
			return this.ready;
		}, 2000);
	}

	/** The clip editor popup over the page's viewport (src/extension/clipSlot.ts). */
	clipEditor(message: ToClipPopup): void {
		this.post(message);
	}

	/** Asks what part `chain` (its label) plays from cycle `from` for `cycles` cycles. Answered with `clipHaps`. False before the page is ready. */
	clipQuery(id: number, chain: string, from: number, cycles: number): boolean {
		if (!this.ready) return false;
		this.post({ type: 'clipQuery', id, chain, from, cycles });
		return true;
	}

	/** Asks for the haps of parts `chains` (all when undefined) in [0, cycles), for Render to .mid. Answered with `midiHaps`. */
	midiQuery(id: number, chains: string[] | undefined, cycles: number): boolean {
		if (!this.ready) return false;
		this.post({ type: 'midiQuery', id, ...(chains ? { chains } : {}), cycles });
		return true;
	}

	/** Asks for every hap of every part in [0, cycles) after evaluating the code as it is, for the tutorial's Verify. False before the page is ready. */
	tutorialQuery(id: number, cycles: number): boolean {
		if (!this.ready) return false;
		this.post({ type: 'tutorialQuery', id, cycles });
		return true;
	}

	/** The tutorial HUD of this page; null takes it away. */
	tutorialHud(hud: TutorialHud | null): void {
		if (this.ready) this.post({ type: 'tutorial', hud });
	}

	/** Ctrl+Alt+V in this tab: the page does what its Verify button does (plays, then asks the host to verify). */
	tutorialVerify(): void {
		if (this.ready) this.post({ type: 'tutorialVerify' });
	}

	/** A cell of the Session grid: a part (its engine label) loops a section or a clip from the next bar line, or stops there. */
	launchClip(launch: Omit<Extract<ToWebview, { type: 'launchClip' }>, 'type'>): void {
		if (this.ready) this.post({ type: 'launchClip', ...launch });
	}

	/** Jumps to the start of a section at the next bar line: a scene launch of the Session grid. */
	launch(section: number): void {
		if (this.ready) this.post({ type: 'launch', section });
	}

	private packsTimer: ReturnType<typeof setTimeout> | undefined;
	/** After an edit, wait until the typing stops. A half typed `samples('github:...` is not a pack. */
	private sendPacksSoon(): void {
		clearTimeout(this.packsTimer);
		this.packsTimer = setTimeout(() => {
			void this.sendPacks();
			void this.sendFirmwareCache();
		}, 1500);
	}

	/**
	 * Tells the webview which remote packs the song loads, with the cached copy of the
	 * ones we have, and starts the download of the others. The webview registers them at
	 * once, so their sounds are in the Sounds view before the song has played.
	 */
	private async sendPacks(download = true): Promise<void> {
		const folder = vscode.workspace.getWorkspaceFolder(this.document.uri)?.uri;
		if (!this.ready || !folder) return;
		const sources = findPackSources(this.document.getText());
		const packs = await Promise.all(sources.map((source) => this.host.packs.info(source, folder, this.panel.webview)));
		this.post({ type: 'packs', packs });
		if (download) for (const pack of packs) if (!pack.cached) void this.host.packs.ensure(pack.source, folder);
	}

	/**
	 * Tells the webview which firmware addresses of the song are cached, with the URL of each copy, and starts the
	 * download of the others. The webview loads a cached one from the copy and the rest from the network.
	 */
	private async sendFirmwareCache(): Promise<void> {
		const folder = vscode.workspace.getWorkspaceFolder(this.document.uri)?.uri;
		if (!this.ready || !folder) return;
		const map: FirmwareCacheMap = {};
		for (const url of findFirmwareUrls(this.document.getText())) {
			const cached = await this.host.firmwareCache.cached(url, folder, this.panel.webview);
			if (cached) map[url] = cached;
			else void this.host.firmwareCache.ensure(url, folder);
		}
		this.post({ type: 'firmwareCache', map });
	}

	/** Scans the samples folder again, after files were added or removed. */
	async refreshSamples(): Promise<void> {
		if (!this.ready) return;
		this.post({ type: 'samples', samples: await scanSamples(await this.samplesFolder(), this.panel.webview) });
	}

	/** Scans the firmware folder again, after files were added or removed. */
	async refreshFirmware(): Promise<void> {
		if (!this.ready) return;
		this.post({ type: 'firmware', firmware: await scanFirmware(await this.firmwareFolder(), this.panel.webview) });
	}

	play(): void {
		if (this.ready) return this.post({ type: 'play' });
		// A page that never loads takes every Play here and stays silent: the line is the trace of that.
		this.host.output.appendLine(`[${this.mode}] play waits for the page to load`);
		this.playWhenReady = true;
	}

	/** Asks the page for its diagnostics lines, which come back through its log (src/webview/diagnose.ts). */
	diagnose(): boolean {
		if (this.ready) this.post({ type: 'diagnose' });
		return this.ready;
	}

	stop(): void {
		// Stop also ends a recording, as Live's Stop does: the take so far is kept.
		if (this.recording) this.record(false);
		// Stopped from now on: an edit that lands before the page reports it (a clip take written by the same Stop)
		// must not play the song again through evaluateIfPlaying.
		this.state = { ...this.state, started: false };
		this.post({ type: 'stop' });
	}

	/** Record on or off. On plays the song if it does not; off writes what was heard next to the song. */
	record(on = !this.recording): void {
		if (on === this.recording || this.rendering) return;
		this.recording = on;
		this.post({ type: 'record', on });
		this.host.onState(this);
	}

	/** Ends the notification of a render in progress. */
	private renderDone?: () => void;

	/**
	 * Renders the song: the engine plays it from the start with the speakers off and records it, so it takes as long
	 * as the song. A notification says so, and its Cancel stops the song, which ends the render without a file.
	 */
	render(cycles: number): void {
		if (this.rendering) return;
		if (this.recording) this.record(false);
		this.rendering = true;
		this.post({ type: 'render', cycles });
		this.host.onState(this);
		const name = this.document.uri.path.split('/').pop();
		void vscode.window.withProgress(
			{ location: vscode.ProgressLocation.Notification, title: `strdltn: rendering ${name}. It plays once from the start, with the sound off, and takes as long as the song`, cancellable: true },
			(_progress, token) =>
				new Promise<void>((resolve) => {
					this.renderDone = resolve;
					token.onCancellationRequested(() => this.stop());
				}),
		);
	}

	private logLine(line: string): void {
		this.logs.push(line);
		this.host.output.appendLine(line);
	}

	post(message: ToWebview): void {
		void this.panel.webview.postMessage(message);
	}

	/** A message of the page. Public so the integration test can send what the page would. */
	async receive(message: FromWebview): Promise<void> {
		if (isMidiMessage(message)) return this.host.midi.receive(this.midiId, (m) => this.post(m), message);
		switch (message.type) {
			case 'ready': {
				const samples = await scanSamples(await this.samplesFolder(), this.panel.webview);
				const firmware = await scanFirmware(await this.firmwareFolder(), this.panel.webview);
				this.sync = new SyncHost(lf(this.document.getText()), this.sync.version + 1);
				this.writes = new DocumentWrites(this.sync.text);
				this.post({ type: 'init', text: this.sync.text, version: this.sync.version, mode: this.mode, samples, firmware, settings: editorSettings() });
				if (this.host.limiterEnabled?.()) this.post({ type: 'limiter', on: true });
				this.activityWanted = !!this.host.activityWanted?.();
				if (this.activityWanted) this.post({ type: 'activity', on: true });
				if (this.spectrumWanted.length) this.post({ type: 'spectrum', chains: this.spectrumWanted });
				this.ready = true;
				this.host.onState(this);
				void this.sendPacks();
				void this.sendFirmwareCache();
				if (this.playWhenReady) {
					this.playWhenReady = false;
					this.post({ type: 'play' });
				}
				this.host.onReady?.(this);
				break;
			}
			case 'tutorial':
				this.host.onTutorial?.(this, message.action);
				break;
			case 'tutorialHaps':
				this.host.onTutorialHaps?.(this, message);
				break;
			case 'tutorialView':
				this.host.onTutorialView?.(this, message.view);
				break;
			case 'tutorialPlace':
				this.host.onTutorialPlace?.(message.place);
				break;
			case 'push':
				this.applyPush(message.version, message.updates);
				break;
			case 'state':
				this.state = message.state;
				this.host.onState(this);
				break;
			case 'evaluated':
				this.showError(message.error);
				this.host.onEvaluated?.(this, !message.error);
				break;
			case 'clipHaps':
				this.host.onClipHaps?.(this, message.id, message.haps);
				break;
			case 'midiHaps':
				this.host.onMidiHaps?.(this, message);
				break;
			case 'knobLearnAt':
				void this.host.onKnobLearn?.(this.document, message.from, message.toggle);
				break;
			case 'mappingRemove':
				void this.host.onMappingRemove?.(this, message.cc, message.line);
				break;
			case 'toggleChain':
				void this.host.onToggleChain?.(this.document, message.chain, message.button);
				break;
			case 'arrangement':
				this.host.onArrangement?.(this, message.message);
				break;
			case 'functionDoc':
				this.post({ type: 'functionDoc', id: message.id, doc: this.host.functionDoc?.(message.name) });
				break;
			case 'viewJump':
				this.viewMode = 'strudel';
				this.host.onViewJump?.(this, message.offset);
				break;
			case 'openClip':
				this.host.onOpenClip?.(this.document, message.chain, message.cursor);
				break;
			case 'clipEditor':
			case 'clipEditorClosed':
				this.host.onClipEditor?.(this, message);
				break;
			case 'dropItem':
				void this.host.onDrop?.(this.document, message.offset, message);
				break;
			case 'pointerEnter':
				this.host.onPointerEnter?.(this.document, message.offset);
				break;
			case 'wantEmuWasm':
				void this.host.onWantEmuWasm?.().then(
					(uri) => this.post({ type: 'emuWasm', url: uri ? this.panel.webview.asWebviewUri(uri).toString() : undefined }),
					() => this.post({ type: 'emuWasm', url: undefined }),
				);
				break;
			case 'cacheFiles': {
				const folder = vscode.workspace.getWorkspaceFolder(this.document.uri)?.uri;
				const cached = folder && (await this.host.packs.files(message.base, message.files, folder));
				this.post({ type: 'cachedFiles', id: message.id, base: cached && `${this.panel.webview.asWebviewUri(cached).toString()}/` });
				break;
			}
			case 'sounds':
				this.host.onSounds(message.sounds);
				break;
			case 'cursor':
				this.cursors.answer(message.id, message.offset);
				break;
			case 'firmwareStoreRead': {
				const files = (await this.host.onFirmwareStoreRead?.(this, message.firmware).catch(() => undefined)) ?? {};
				this.post({ type: 'firmwareStoreFiles', id: message.id, files });
				break;
			}
			case 'firmwareStore':
				this.host.onFirmwareStore?.(this, message.firmware, message.name, message.data);
				break;
			case 'scopes':
				this.host.onScopes?.(this.document, message.scopes);
				break;
			case 'clock':
				this.host.onClock?.(this.document, { cycle: message.cycle, cps: message.cps, at: message.at });
				break;
			case 'activity':
				this.host.onActivity?.(this.document, message.report);
				break;
			case 'clipLaunches':
				this.host.onClipLaunches?.(this.document, message.launches);
				break;
			case 'jump': {
				const { type: _type, ...jump } = message;
				this.host.onJump?.(this.document, jump);
				break;
			}
			case 'sliderLive':
				this.host.onSliderLive?.(this.document, message.from, message.value);
				break;
			case 'knobGhost':
				this.host.onKnobGhost?.(this.document, message.from, message.value);
				break;
			case 'devices':
				this.host.onDevices?.(this, message.devices);
				break;
			case 'frame':
				this.host.onFrame?.(this, message.key, message.px, message.values);
				break;
			case 'spectrum':
				this.host.onSpectrum?.(this, message.chain, message.bins, message.wave);
				break;
			case 'caret':
				this.host.onCaret?.(this, message.offset, message.anchor ?? message.offset);
				break;
			case 'audio':
				if (message.kind === 'render') {
					this.rendering = false;
					this.renderDone?.();
				}
				else this.recording = false;
				this.host.onState(this);
				await this.host.onAudio?.(this, message.kind, message.wav, { seconds: message.seconds, peak: message.peak });
				break;
			case 'audioError':
				// In the log too: the notification alone left no trace for the Output channel or the test.
				this.logLine(`[${this.mode}] error: ${message.kind} failed: ${message.message}`);
				if (message.kind === 'render') {
					this.rendering = false;
					this.renderDone?.();
				}
				else this.recording = false;
				this.host.onState(this);
				void vscode.window.showErrorMessage(`strdltn: ${message.kind === 'render' ? 'the render' : 'the recording'} failed: ${message.message}`);
				break;
			case 'log':
				this.logLine(`[${this.mode}] ${message.level}: ${message.message}`);
				break;
		}
	}

	/**
	 * Shows the error of an evaluation as a problem of the document, or takes the old
	 * one away after a good evaluation. An error we could not place goes on the first
	 * line: the Problems view needs a line, and the message is what matters.
	 */
	private showError(error?: { message: string; from?: number; to?: number }): void {
		this.error = error?.message;
		if (!error) {
			this.host.diagnostics.delete(this.document.uri);
		} else {
			const placed = error.from !== undefined && error.to !== undefined && error.to <= this.document.getText().length;
			const range = placed
				? (() => {
						// The offsets are in the webview's text with `\n` line endings. Line and column fit the document whatever its line endings.
						const text = lf(this.document.getText());
						const from = lineColumn(text, error.from!);
						const to = lineColumn(text, error.to!);
						return new vscode.Range(from.line, from.character, to.line, to.character);
					})()
				: this.document.lineAt(0).range;
			const diagnostic = new vscode.Diagnostic(range, error.message, vscode.DiagnosticSeverity.Error);
			diagnostic.source = 'strdltn';
			this.host.diagnostics.set(this.document.uri, [diagnostic]);
		}
		this.host.onState(this);
	}

	/**
	 * The samples folder nearest to the file: beside it, or in a parent folder, up to
	 * the workspace root. A song in a subfolder of a bigger repo then still finds the
	 * samples that belong to it.
	 */
	private samplesFolder(): Promise<vscode.Uri> {
		return this.nearestFolder(vscode.workspace.getConfiguration('strdltn').get<string>('samplesFolder', 'samples'));
	}

	/** The firmware folder nearest to the file, found the same way as the samples. */
	private firmwareFolder(): Promise<vscode.Uri> {
		return this.nearestFolder(vscode.workspace.getConfiguration('strdltn').get<string>('firmwareFolder', 'firmware'));
	}

	private async nearestFolder(name: string): Promise<vscode.Uri> {
		const root = vscode.workspace.getWorkspaceFolder(this.document.uri)?.uri;
		let folder = vscode.Uri.joinPath(this.document.uri, '..');
		for (;;) {
			const candidate = vscode.Uri.joinPath(folder, name);
			try {
				const stat = await vscode.workspace.fs.stat(candidate);
				if (stat.type & vscode.FileType.Directory) return candidate;
			} catch {
				// Not here, look one folder up.
			}
			const parent = vscode.Uri.joinPath(folder, '..');
			if (!root || folder.toString() === root.toString() || parent.toString() === folder.toString()) return candidate;
			folder = parent;
		}
	}

	/**
	 * Changes typed in the webview. Taken when they start from the version the host is at;
	 * otherwise dropped, and the webview sends them again after it has received what it
	 * missed. Each one is confirmed to the webview at once and written into the document
	 * after, by line and column, so the file keeps its own line endings.
	 */
	private applyPush(version: number, updates: SyncUpdate[]): void {
		const accepted = this.sync.push(version, updates);
		if (!accepted?.length) return;
		this.post({ type: 'changes', updates: accepted.map((a) => a.update) });
		for (const { changes } of accepted) this.writes.add(changes);
		void this.write();
		this.sendPacksSoon();
	}

	/** Writes what is queued into the document, one write at a time. A refused write is queued again. */
	private async write(attempt = 0): Promise<void> {
		if (this.writing) return;
		const edits = this.writes.take();
		if (!edits) return;
		const edit = new vscode.WorkspaceEdit();
		for (const e of edits) edit.replace(this.document.uri, new vscode.Range(e.start.line, e.start.character, e.end.line, e.end.character), e.text);
		this.writing = true;
		const landed = await vscode.workspace.applyEdit(edit);
		this.writing = false;
		if (landed) return this.write();
		this.writes.failed();
		// Refused because the document moved in the meantime: its change has been taken in by now, so try again.
		if (attempt < 20) return this.write(attempt + 1);
		this.resync();
	}

	/** A change of the document. Our own writes come back here too, and are recognized. */
	private documentChanged(event: vscode.TextDocumentChangeEvent): void {
		const text = lf(this.document.getText());
		if (text === this.writes.document) return;
		const edits = event.contentChanges.map((c) => ({ start: c.range.start, end: c.range.end, text: c.text }));
		const outside = this.writes.changed(text, edits);
		if (outside) {
			this.post({ type: 'changes', updates: [this.sync.change(outside)] });
			this.sendPacksSoon();
		}
		void this.write();
	}

	/** The two sides could not be kept in step: the webview takes the document as it is. */
	private resync(): void {
		this.sync = new SyncHost(lf(this.document.getText()), this.sync.version + 1);
		this.writes = new DocumentWrites(this.sync.text);
		this.host.output.appendLine(`[${this.mode}] text sync started over at version ${this.sync.version}`);
		this.post({ type: 'reset', text: this.sync.text, version: this.sync.version });
	}

	private html(): string {
		const webview = this.panel.webview;
		const script = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js'));
		// The styles of the pieces the page imports: part folds, the viewport's Arrangement and Session, the clip popup.
		const styles = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css'));
		// What each relaxed rule is for: 'unsafe-eval', Strudel evaluates the user's code; data: in script-src,
		// superdough loads its AudioWorklets from data: URLs.
		// - https://unpkg.com: upstream initHydra() imports hydra-synth from there at run time.
		// - 'unsafe-inline' styles: CodeMirror and the Strudel themes inject style elements.
		// - https: in connect-src: sample packs such as github:tidalcycles/dirt-samples.
		const csp = [
			`default-src 'none'`,
			`script-src ${webview.cspSource} https://unpkg.com data: blob: 'unsafe-eval'`,
			`worker-src ${webview.cspSource} data: blob:`,
			`style-src ${webview.cspSource} 'unsafe-inline'`,
			`img-src ${webview.cspSource} https: data: blob:`,
			`media-src ${webview.cspSource} https: data: blob:`,
			`font-src ${webview.cspSource} https: data:`,
			`connect-src ${webview.cspSource} https: data: blob:`,
		].join('; ');
		return /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
	html, body { height: 100%; margin: 0; padding: 0; background: var(--background, #222); color: var(--foreground, #fff); }
	/* Above the fullscreen canvas that upstream getDrawContext() appends to the body. */
	#editor { position: relative; z-index: 1; min-height: 100%; }
	/* The canvases of ._scope() and ._pianoroll() are block widgets of CodeMirror. A canvas is
	   inline by default, so it sat on a line box a few pixels taller than itself, and
	   CodeMirror, which measures the canvas, did not count them: every widget above a line
	   moved the clicks there further down (measured in the integration test). */
	#editor .cm-content > canvas { display: block; }
	/* !important because StrudelMirror sets an inline display:block on its root. */
	body.stage #editor { display: none !important; }
	#dock { position: relative; z-index: 1; display: none; flex-direction: column; gap: 14px; padding: 10px 12px; font: 12px var(--vscode-font-family, sans-serif); }
	body.stage #dock { display: flex; }
	.dock-group h2 { margin: 0 0 6px; padding-bottom: 3px; font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
		opacity: .7; border-bottom: 1px solid rgba(128, 128, 128, .35); }
	/* A song may draw a full page visual behind the stage. Frosted backdrop keeps rows crisp over Hydra. */
	.dock-group {
		padding: 8px 10px;
		border-radius: 6px;
		background: rgba(14, 16, 20, .64);
		border: 1px solid rgba(255, 255, 255, .1);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
	}
	.dock-row { display: grid; grid-template-columns: 150px 1fr; align-items: center; gap: 10px; padding: 3px 0; }
	.dock-slot canvas { max-width: 100%; height: auto !important; }
	.dock-label { display: flex; flex-direction: column; min-width: 0; }
	.dock-label span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; }
	.dock-label small { opacity: .55; font-size: 10px; }
	.dock-slot { display: flex; align-items: center; gap: 8px; min-width: 0; overflow: hidden; }
	.dock-slot input[type=range] { flex: 1; max-width: 320px; accent-color: var(--vscode-focusBorder, #3794ff); }
	.dock-slot output { width: 64px; font-family: var(--vscode-editor-font-family, monospace); font-variant-numeric: tabular-nums; opacity: .85; }
	/* Line actions (track color bar + M / S / C), left of the line numbers (main.ts, lineActions). */
	.strdltn-actions .cm-gutterElement { padding: 0 6px 0 4px; display: flex; align-items: center; }
	.strdltn-act-row { display: inline-grid; grid-template-columns: 3px 15px 15px 15px 15px; gap: 3px; align-items: center; } .strdltn-act-row > .strdltn-act-color { margin-right: 3px; }
	.strdltn-act-color { display: inline-block; width: 3px; height: 100%; min-height: 15px; border-radius: 1px; background: transparent; }
	.strdltn-act-gap { display: inline-block; width: 15px; height: 15px; }
	.strdltn-act { display: inline-flex; align-items: center; justify-content: center; width: 15px; height: 15px; border-radius: 3px;
		font: 700 9px/1 var(--vscode-font-family, sans-serif); cursor: pointer; user-select: none;
		color: var(--vscode-descriptionForeground, #8b949e); background: rgba(128, 128, 128, .12); border: 1px solid rgba(128, 128, 128, .25); opacity: .72; }
	.strdltn-act:hover { opacity: 1; border-color: rgba(255, 255, 255, .45); color: var(--vscode-editor-foreground, #fff); }
	/* Harmonized M (amber) and S (vivid blue) matching Mixer strips and native editor badges. */
	.strdltn-act-m.on { background: #e5a00d; border-color: #e5a00d; color: #111; opacity: 1; }
	.strdltn-act-s.on { background: var(--vscode-charts-blue, #3794ff); border-color: var(--vscode-charts-blue, #3794ff); color: #fff; opacity: 1; }
	.strdltn-act-c.on { background: var(--vscode-charts-green, #3fb950); border-color: var(--vscode-charts-green, #3fb950); color: #111; opacity: 1; }
	.strdltn-act-c.learning { background: var(--vscode-charts-red, #f85149); border-color: var(--vscode-charts-red, #f85149); color: #fff; opacity: 1; animation: strdltn-learn 1s ease-in-out infinite; }
	@keyframes strdltn-learn { 50% { opacity: .45; } }
	.strdltn-act-e svg { display: block; }
	/* Glassmorphic audio unlock overlay. Clicking anywhere on #unlock enables Web Audio. */
	#unlock {
		position: fixed;
		z-index: 4;
		inset: 0;
		display: none;
		align-items: center;
		justify-content: center;
		background: rgba(10, 12, 16, 0.58);
		backdrop-filter: blur(10px);
		-webkit-backdrop-filter: blur(10px);
		color: #fff;
		font-family: var(--vscode-font-family, system-ui, sans-serif);
		cursor: pointer;
	}
	#unlock.visible { display: flex; }
	.unlock-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		padding: 22px 30px;
		border-radius: 12px;
		background: rgba(24, 27, 34, 0.78);
		border: 1px solid rgba(255, 255, 255, 0.14);
		box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
		text-align: center;
	}
	.unlock-mark { font-size: 14px; font-weight: 700; letter-spacing: .04em; opacity: .9; }
	.unlock-mark em { font-style: normal; color: #3fb950; }
	.unlock-play {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 9px 22px;
		border-radius: 999px;
		border: 0;
		background: #3fb950;
		color: #0b130d;
		font-size: 14px;
		font-weight: 700;
		cursor: pointer;
		box-shadow: 0 4px 14px rgba(63, 185, 80, 0.35);
	}
	.unlock-play:hover { filter: brightness(1.08); }
	.unlock-hint { font-size: 11.5px; opacity: .72; max-width: 280px; }
	/* Compact inline dismissible eval error toast with Jump-to-error button. */
	#error-toast {
		position: fixed;
		z-index: 3;
		left: 14px;
		right: 14px;
		bottom: 12px;
		display: none;
		align-items: center;
		gap: 8px;
		padding: 7px 10px;
		border-radius: 6px;
		border: 1px solid rgba(241, 76, 76, 0.55);
		background: rgba(38, 16, 18, 0.92);
		backdrop-filter: blur(8px);
		-webkit-backdrop-filter: blur(8px);
		color: #ffd6d6;
		font: 12px/1.35 var(--vscode-font-family, system-ui, sans-serif);
		box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
	}
	#error-toast.visible { display: flex; }
	#error-toast .err-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: #f14c4c; }
	#error-toast .err-msg { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--vscode-editor-font-family, monospace); font-size: 11.5px; }
	#error-toast .err-jump {
		flex: none;
		padding: 3px 8px;
		border-radius: 4px;
		border: 1px solid rgba(255, 255, 255, .25);
		background: rgba(241, 76, 76, 0.25);
		color: #fff;
		font-size: 11px;
		font-weight: 600;
		cursor: pointer;
	}
	#error-toast .err-jump:hover { background: rgba(241, 76, 76, 0.45); }
	#error-toast .err-close { flex: none; width: 20px; height: 20px; border: 0; background: none; color: inherit; opacity: .75; font-size: 15px; line-height: 1; cursor: pointer; }
	#error-toast .err-close:hover { opacity: 1; }
</style>
<link rel="stylesheet" href="${styles}">
</head>
<body>
<div id="editor"></div>
<div id="dock"></div>
<div id="error-toast" role="alert">
	<span class="err-dot"></span>
	<span class="err-msg"></span>
	<button class="err-jump" type="button" hidden>Jump to error</button>
	<button class="err-close" type="button" title="Dismiss">&times;</button>
</div>
<div id="unlock">
	<div class="unlock-card">
		<div class="unlock-mark"><em>[str]</em>dltn Live<em>[code]</em></div>
		<button class="unlock-play" type="button">&#9654; Enable Audio &amp; Play</button>
		<div class="unlock-hint">Webviews require one click before starting Web Audio.</div>
	</div>
</div>
<script type="module" src="${script}"></script>
</body>
</html>`;
	}
}
