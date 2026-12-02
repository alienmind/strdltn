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
import { editorPageHtml } from './editorPage';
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
	/** Whether a visible Faders view shows this engine's song, sent when a webview becomes ready. */
	metersWanted?(session: Session): boolean;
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
		context: vscode.ExtensionContext,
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
		panel.webview.html = editorPageHtml(panel.webview, context.extensionUri);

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
	private metersWanted = false;

	/** A visible Faders view shows this song: the engine reads its meters and sends `scopes`. */
	wantMeters(on: boolean): void {
		if (this.metersWanted === on) return;
		this.metersWanted = on;
		if (this.ready) this.post({ type: 'meters', on });
	}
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
		if (message.type === 'ready') return this.pageReady();
		if (this.relayPage(message) || this.relayPlayback(message)) return;
		switch (message.type) {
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
			case 'functionDoc':
				this.post({ type: 'functionDoc', id: message.id, doc: this.host.functionDoc?.(message.name) });
				break;
			case 'viewJump':
				this.viewMode = 'strudel';
				this.host.onViewJump?.(this, message.offset);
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
			case 'cursor':
				this.cursors.answer(message.id, message.offset);
				break;
			case 'firmwareStoreRead': {
				const files = (await this.host.onFirmwareStoreRead?.(this, message.firmware).catch(() => undefined)) ?? {};
				this.post({ type: 'firmwareStoreFiles', id: message.id, files });
				break;
			}
			case 'audio':
				this.takeEnded(message.kind);
				await this.host.onAudio?.(this, message.kind, message.wav, { seconds: message.seconds, peak: message.peak });
				break;
			case 'audioError':
				// In the log too: the notification alone left no trace for the Output channel or the test.
				this.logLine(`[${this.mode}] error: ${message.kind} failed: ${message.message}`);
				this.takeEnded(message.kind);
				void vscode.window.showErrorMessage(`strdltn: ${message.kind === 'render' ? 'the render' : 'the recording'} failed: ${message.message}`);
				break;
			case 'log':
				this.logLine(`[${this.mode}] ${message.level}: ${message.message}`);
				break;
		}
	}

	/** A recording or a render came back or failed: the transport says so again. */
	private takeEnded(kind: 'record' | 'render'): void {
		if (kind === 'render') {
			this.rendering = false;
			this.renderDone?.();
		} else this.recording = false;
		this.host.onState(this);
	}

	/** The page has loaded: it gets the song, the samples, the firmwares and the state it missed. */
	private async pageReady(): Promise<void> {
		const samples = await scanSamples(await this.samplesFolder(), this.panel.webview);
		const firmware = await scanFirmware(await this.firmwareFolder(), this.panel.webview);
		this.sync = new SyncHost(lf(this.document.getText()), this.sync.version + 1);
		this.writes = new DocumentWrites(this.sync.text);
		this.post({ type: 'init', text: this.sync.text, version: this.sync.version, mode: this.mode, samples, firmware, settings: editorSettings() });
		if (this.host.limiterEnabled?.()) this.post({ type: 'limiter', on: true });
		this.activityWanted = !!this.host.activityWanted?.();
		if (this.activityWanted) this.post({ type: 'activity', on: true });
		this.metersWanted = !!this.host.metersWanted?.(this);
		if (this.metersWanted) this.post({ type: 'meters', on: true });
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
	}

	/** What the page asks of the views that sit around it: the tutorial, the clips, the gutter, a drop. True when the message was one of them. */
	private relayPage(message: FromWebview): boolean {
		switch (message.type) {
			case 'tutorial':
				this.host.onTutorial?.(this, message.action);
				return true;
			case 'tutorialHaps':
				this.host.onTutorialHaps?.(this, message);
				return true;
			case 'tutorialView':
				this.host.onTutorialView?.(this, message.view);
				return true;
			case 'tutorialPlace':
				this.host.onTutorialPlace?.(message.place);
				return true;
			case 'clipHaps':
				this.host.onClipHaps?.(this, message.id, message.haps);
				return true;
			case 'midiHaps':
				this.host.onMidiHaps?.(this, message);
				return true;
			case 'knobLearnAt':
				void this.host.onKnobLearn?.(this.document, message.from, message.toggle);
				return true;
			case 'mappingRemove':
				void this.host.onMappingRemove?.(this, message.cc, message.line);
				return true;
			case 'toggleChain':
				void this.host.onToggleChain?.(this.document, message.chain, message.button);
				return true;
			case 'arrangement':
				this.host.onArrangement?.(this, message.message);
				return true;
			case 'openClip':
				this.host.onOpenClip?.(this.document, message.chain, message.cursor);
				return true;
			case 'clipEditor':
			case 'clipEditorClosed':
				this.host.onClipEditor?.(this, message);
				return true;
			case 'dropItem':
				void this.host.onDrop?.(this.document, message.offset, message);
				return true;
			case 'pointerEnter':
				this.host.onPointerEnter?.(this.document, message.offset);
				return true;
			default:
				return false;
		}
	}

	/** What the engine reports while it plays, passed on to the host as it is. True when the message was one of them. */
	private relayPlayback(message: FromWebview): boolean {
		switch (message.type) {
			case 'sounds':
				this.host.onSounds(message.sounds);
				return true;
			case 'firmwareStore':
				this.host.onFirmwareStore?.(this, message.firmware, message.name, message.data);
				return true;
			case 'scopes':
				this.host.onScopes?.(this.document, message.scopes);
				if (message.clock) this.host.onClock?.(this.document, message.clock);
				return true;
			case 'clock':
				this.host.onClock?.(this.document, { cycle: message.cycle, cps: message.cps, at: message.at });
				return true;
			case 'activity':
				this.host.onActivity?.(this.document, message.report);
				return true;
			case 'clipLaunches':
				this.host.onClipLaunches?.(this.document, message.launches);
				return true;
			case 'jump': {
				const { type: _type, ...jump } = message;
				this.host.onJump?.(this.document, jump);
				return true;
			}
			case 'sliderLive':
				this.host.onSliderLive?.(this.document, message.from, message.value);
				return true;
			case 'knobGhost':
				this.host.onKnobGhost?.(this.document, message.from, message.value);
				return true;
			case 'devices':
				this.host.onDevices?.(this, message.devices);
				return true;
			case 'frame':
				this.host.onFrame?.(this, message.key, message.px, message.values);
				return true;
			case 'spectrum':
				this.host.onSpectrum?.(this, message.chain, message.bins, message.wave);
				return true;
			case 'caret':
				this.host.onCaret?.(this, message.offset, message.anchor ?? message.offset);
				return true;
			default:
				return false;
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
}
