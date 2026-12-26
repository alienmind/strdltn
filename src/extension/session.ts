import * as vscode from 'vscode';
import { DocumentWrites, lf, SyncHost, type SyncUpdate } from '../shared/sync';
import { songErrorDiagnostic } from './songError';
import type { EditorAction, EngineState, FromWebview, Mode, ToWebview } from '../shared/protocol';
import type { TutorialHud } from '../shared/tutorial';
import type { EvalTiming } from '../shared/quantize';
import { pageMessageProblem } from '../shared/pageMessage';
import { PageResources, songRoots } from './pageResources';
import { editorSettings, turnOnVisuals } from './editorSettings';
import type { SessionHost } from './sessionHostApi';
import { isMidiMessage } from './midi';
import type { InsertArgument } from '../shared/context';
import type { ToArrangement } from '../shared/arrangement';
import type { DeviceRequest } from '../shared/devices';
import type { SessionSurface } from './visuals';
import type { PageMode } from '../shared/viewHistory';
import { Answers } from '../shared/answers';
import { editorPageHtml } from './editorPage';
import { EngineWants } from '../shared/engineWants';
import { readEngineClock } from '../shared/engineEvents';
import type { ToClipPopup } from '../shared/clipView';

export type { SessionHost } from './sessionHostApi';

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
	/** Stop was sent and the page has not reported it yet: a report sent before the page got Stop is stale. */
	private stopping = false;
	/** What the page is asked to stream: activity, meters, spectrum. */
	private readonly wants = new EngineWants((message) => this.post(message), () => this.ready);
	private readonly disposables: vscode.Disposable[] = [];
	/** The samples, firmwares and packs the page loads. */
	private readonly resources: PageResources;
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
		panel.webview.options = {
			enableScripts: true,
			localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist'), vscode.Uri.joinPath(context.globalStorageUri, 'firmware'), ...songRoots(document.uri)],
		};
		panel.webview.html = editorPageHtml(panel.webview, context.extensionUri);
		this.resources = new PageResources({ document, addresses: panel.webview, packs: host.packs, firmwareCache: host.firmwareCache, post: (message) => this.post(message), ready: () => this.ready });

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
			host.packs.onDidChange((what) => void this.resources.sendPacks(what === 'cached')),
			host.firmwareCache.onDidChange(() => void this.resources.sendFirmwareCache()),
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (!event.affectsConfiguration('strdltn.editor') && !event.affectsConfiguration('strdltn.visuals') && !event.affectsConfiguration('strdltn.engine.latency') && !event.affectsConfiguration('strdltn.experimental.samplePrefetch') && !event.affectsConfiguration('editor.fontFamily') && !event.affectsConfiguration('editor.fontSize')) return;
				this.post({ type: 'settings', settings: editorSettings(host.engineSilent()) });
			}),
			panel.onDidChangeViewState(() => {
				if (panel.active) this.lastActiveAt = Date.now();
				host.onState(this);
			}),
		);
		panel.onDidDispose(() => {
			this.disposables.forEach((d) => d.dispose());
			this.resources.dispose();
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

	/** The Racks shown are of parts `chains` (`$lead`, `$#0`): the engine sends their spectrum and wave. Empty stops it. */
	spectrum(chains: string[]): void {
		this.wants.setSpectrum(chains);
	}

	/** A song tab shows the Arrangement or the Session: the engine samples its parts after each evaluation. */
	wantActivity(on: boolean): void {
		this.wants.setActivity(on);
	}

	/** A Faders view in sight shows this song: the engine reads the meters of the whole mix and of `parts`, and sends `scopes`. */
	wantMeters(parts: string[] | false): void {
		this.wants.setMeters(parts);
	}

	/** The meters and the spectrum wanted of this song's engine now. */
	get streams(): { meters: string[] | false; spectrum: string[] } {
		return this.wants.streams;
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

	/** Asks what the calls of a part did, for the Rack's pictures. Answered with `lensHaps`. */
	lensQuery(question: Omit<Extract<ToWebview, { type: 'lensQuery' }>, 'type'>): boolean {
		if (this.ready) this.post({ type: 'lensQuery', ...question });
		return this.ready;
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

	/** Scans the samples folder again, after files were added or removed. */
	async refreshSamples(): Promise<void> {
		if (!this.ready) return;
		this.post({ type: 'samples', samples: await this.resources.samples() });
	}

	/** Scans the firmware folder again, after files were added or removed. */
	async refreshFirmware(): Promise<void> {
		if (!this.ready) return;
		this.post({ type: 'firmware', firmware: await this.resources.firmware() });
	}

	/** Plays or evaluates the song; `at: 'now'` for an edit from a view, heard at once whatever the quantization (`evalTiming`). */
	play(at: EvalTiming = 'boundary'): void {
		this.stopping = false;
		if (this.ready) return this.post(at === 'now' ? { type: 'play', at } : { type: 'play' });
		// A page that never loads takes every Play here and stays silent: the line is the trace of that.
		this.host.output.appendLine(`[${this.mode}] play waits for the page to load`);
		this.playWhenReady = true;
	}

	stop(): void {
		// Stop also ends a recording, as Live's Stop does: the take so far is kept.
		if (this.recording) this.record(false);
		// Stopped from now on: an edit that lands before the page reports it (a clip take written by the same Stop)
		// must not play the song again through evaluateIfPlaying.
		this.state = { ...this.state, started: false };
		this.stopping = true;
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
		this.host.onPost?.(this, message);
	}

	/** A message of the page. Public so the integration test can send what the page would. */
	async receive(message: FromWebview): Promise<void> {
		const problem = pageMessageProblem(message);
		if (problem) return this.logLine(`[${this.mode}] a message of the page was dropped: ${problem}`);
		if (isMidiMessage(message)) return this.host.midi.receive(this.midiId, (m) => this.post(m), message);
		if (message.type === 'ready') return this.pageReady();
		if (this.relayPage(message) || this.relayPlayback(message)) return;
		switch (message.type) {
			case 'push':
				this.applyPush(message.version, message.updates);
				break;
			case 'state':
				// The page reports its state on every evaluation; one sent while Stop was on its way says it still
				// plays, and an edit landing then (the take that Stop writes) would play the song again.
				if (!message.state.started) this.stopping = false;
				this.state = this.stopping ? { ...message.state, started: false } : message.state;
				this.host.onState(this);
				break;
			case 'evaluated':
				this.showError(message.error);
				this.host.onEvaluated?.(this, !message.error, message.code, message.at);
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
		const samples = await this.resources.samples();
		const firmware = await this.resources.firmware();
		this.sync = new SyncHost(lf(this.document.getText()), this.sync.version + 1);
		this.writes = new DocumentWrites(this.sync.text);
		this.post({ type: 'init', text: this.sync.text, version: this.sync.version, mode: this.mode, samples, firmware, settings: editorSettings(this.host.engineSilent()) });
		if (this.host.limiterEnabled?.()) this.post({ type: 'limiter', on: true });
		this.wants.replay(!!this.host.activityWanted?.(), this.host.metersWanted?.(this) ?? false);
		this.ready = true;
		this.host.onState(this);
		void this.resources.sendPacks();
		void this.resources.sendFirmwareCache();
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
			case 'lensHaps':
				this.host.onLensHaps?.(message);
				return true;
			case 'midiHaps':
				this.host.onMidiHaps?.(this, message);
				return true;
			case 'audioMeasured':
				this.host.onAudioMeasured?.(message);
				return true;
			case 'showVisuals':
				void turnOnVisuals();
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
				return true;
			case 'clock': {
				const clock = readEngineClock(message);
				if (clock) this.host.onClock?.(this.document, clock);
				return true;
			}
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
				this.host.onSliderLive?.(this.document, message.from, message.value, message.id);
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

	/** The error of an evaluation as a problem of the document, or the old one taken away after a good evaluation. */
	private showError(error?: { message: string; from?: number; to?: number }): void {
		this.error = error?.message;
		if (!error) this.host.diagnostics.delete(this.document.uri);
		else this.host.diagnostics.set(this.document.uri, [songErrorDiagnostic(this.document, error)]);
		this.host.onState(this);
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
		this.resources.sendSoon();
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
			this.resources.sendSoon();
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
