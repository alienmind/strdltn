import * as vscode from 'vscode';
import { BROWSER_VIEW } from '../shared/browser';
import { chooseInsertEdits, type InsertArgument } from '../shared/context';
import { DROP_MIME, dropEdits } from '../shared/drop';
import type { ClipHap, FromWebview, SoundInfo } from '../shared/protocol';
import { BrowserView, INDEX_FILE } from './browser';
import { SongList } from './files';
import { FirmwareCache, FirmwareLibrary } from './firmware';
import { FirmwareStore } from './firmwareStore';
import { HotSwap } from './hotSwap';
import { SynthsGallery } from './gallery';
import { FirmwareScreen } from './screen';
import { FirmwareMarket } from './market';
import { firmwareLoadEdit, HARDWARE_FM1_PROFILES, hardwareFirmwareCode, midimapLoadEdit } from '../shared/firmware';
import { labelEdit } from '../shared/chains';
import { ArrangementView } from './arrangement';
import { Automation } from './automation';
import { ViewModes } from './viewModes';
import { PartShading } from './partShading';
import { registerFunctionHover } from './functionHover';
import { findFunction } from '../shared/functionHelp';
import { ClipEditors } from './clips';
import { DevicesView } from './devices';
import { KnobLearn } from './knobs';
import { createMidi } from './midiNative';
import { MidiExport } from './midiExport';
import { Fm1Flasher } from './fm1Flasher';
import { NativeFm1Host } from './nativeFm1';
import { MixerView } from './mixer';
import { RackHost } from './rack';
import { Place } from './surface';
import { lf, lineColumn } from '../shared/sync';
import { formatBytes, PackCache, type CacheUsage } from './packs';
import { Session, type SessionHost } from './session';
import { saveAudio } from './render';
import { DEFAULT_RENDER_CYCLES, renderCycles } from '../shared/render';
import { SnippetLibrary } from './snippets';
import { WelcomeScreen } from './welcome';
import { TutorialGame } from './tutorial';
import { STAGES } from '../shared/levels';
import type { TutorialHud } from '../shared/tutorial';
import { VISUALS_VIEW, VisualsView } from './visuals';
import { drumMachinesWith } from '../shared/generator';
import { createApi, type StrdltnApi } from './api';

export type { StrdltnApi };

/** `git describe` of the checkout this bundle was built from. Set by scripts/build.mjs. */
declare const __BUILD__: string;

const EDITOR_VIEW_TYPE = 'strdltn.editor';

export function activate(context: vscode.ExtensionContext): StrdltnApi {
	const output = vscode.window.createOutputChannel('strdltn');
	// Says which copy is running: the promoted one in the maintainer's own editor
	// (extensionMode Production) or the work in progress in a development host.
	const identity = `strdltn ${context.extension.packageJSON.version} (build ${__BUILD__}, ${vscode.ExtensionMode[context.extensionMode].toLowerCase()})`;
	output.appendLine(identity);
	const sessions = new Set<Session>();
	const packs = new PackCache(output);
	const firmwareCache = new FirmwareCache(output);
	const firmwareLibrary = new FirmwareLibrary(firmwareCache);
	context.subscriptions.push(firmwareLibrary);
	const midi = createMidi(context, output);
	context.subscriptions.push(midi);
	const snippets = new SnippetLibrary();
	const visuals = new VisualsView();
	const songs = new SongList();
	context.subscriptions.push(songs);
	const firmwareStore = new FirmwareStore(output);
	const browser = new BrowserView(context, snippets, songs, output, {
		preview: (name, index) => previewSound(name, index),
		playing: () => [...sessions].some((s) => s.started),
		control: (message) => mixer.control(message),
		insert: (text, bare, argument, bank) => insertText(text, bare, argument, bank),
		insertFirmware: (text, bare, url) => insertFirmware(text, bare, url),
		insertHardware: (id) => insertHardware(id),
		showScreen: (id) => void screen.show(id),
		openEditor: (id) => market.openEditor(id),
		runNative: async (id) => {
			await nativeFm1.toggle(id);
		},
		manageRepos: () => market.manageRepos(),
		flashHardware: (id) => fm1Flasher.flash(id),
		install: (id) => market.install(id),
		installAll: (ids) => market.installAll(ids),
		firmwareFile: async (id) => (await market.screenSource(id))?.file,
		emuWasmFile: () => market.emuWasmFile().catch(() => undefined),
		previewMidi: (portHint, durationMs) => midi.previewNote(portHint, durationMs),
		wantFirmware: () => market.want(),
		openGallery: (tab) => gallery.open(tab),
		hotSwap: async (message) => {
			if (message.type === 'hotSwap') return void (await hotSwapAtCursor());
			if (message.type === 'hotSwapStep') return hotSwap.step(message.delta);
			if (message.type === 'hotSwapPick') return hotSwap.pick(message.id);
			return hotSwap.end(message.keep);
		},
		stopSong: (uri) => {
			for (const session of sessions) if (session.document.uri.toString() === uri.toString() && session.started) session.stop();
		},
		openTutorial: async (id) => {
			await tutorial.open(id);
		},
	});
	const market = new FirmwareMarket(context, firmwareLibrary, browser, output);
	context.subscriptions.push(market);
	const nativeFm1 = new NativeFm1Host(context, firmwareLibrary, market, output);
	const fm1Flasher = new Fm1Flasher(context, context.asAbsolutePath('dist'), firmwareLibrary, market, midi, output);
	let nativeRunningIds: string[] = [];
	const gallery = new SynthsGallery(context, output, {
		itemsFor: (webview) => browser.itemsFor(webview),
		user: () => browser.userIndex(),
		nativeRunning: () => nativeRunningIds,
		flashEnabled: () => vscode.workspace.getConfiguration('strdltn').get<boolean>('experimental.fm1Flash', false),
		wantFirmware: () => market.want(),
		playForWebview: (id, webview) => browser.playForWebview(id, webview),
		insert: (id) => browser.handle({ type: 'insert', id }),
		copy: (id) => browser.handle({ type: 'copy', id }),
		install: (id) => browser.handle({ type: 'install', id }),
		installAll: (ids) => browser.handle({ type: 'installAll', ids }),
		showScreen: (id) => void browser.handle({ type: 'screen', id }),
		openEditor: (id) => void browser.handle({ type: 'openEditor', id }),
		runNative: (id) => browser.handle({ type: 'runNative', id }),
		manageRepos: () => browser.handle({ type: 'manageRepos' }),
		flashHardware: (id) => browser.handle({ type: 'flashHardware', id }),
	});
	context.subscriptions.push(
		gallery,
		browser.onDidChangeItems(() => gallery.refreshItems()),
		browser.onDidChangeUser((user) => gallery.setUser(user)),
		nativeFm1,
		nativeFm1.onDidChange((ids) => {
			nativeRunningIds = ids;
			browser.setNativeRunning(ids);
			gallery.setNativeRunning(ids);
		}),
	);
	// The popup's Insert does what the Library row's does.
	const screen = new FirmwareScreen(
		context,
		(id) => market.screenSource(id),
		output,
		(id) => void browser.handle({ type: 'insert', id: `firmware:${id}` }),
		(id) => market.install(id),
	);
	void firmwareLibrary.refresh();
	// The MIDI category of the Browser: the ports of this machine, kept current by the worker (it reads them every 2 s).
	// Only where the extension host runs on the user's machine: in a Codespace it would list the cloud machine's.
	context.subscriptions.push(midi.onPorts((ports) => browser.setMidiPorts(ports)));
	// MIDI debugging: every message in and out as text in Output > strdltn (see MidiBridge).
	context.subscriptions.push(
		vscode.commands.registerCommand('strdltn.midi.toggleDebug', async () => {
			const config = vscode.workspace.getConfiguration('strdltn.midi');
			const on = !config.get<boolean>('debug', false);
			await config.update('debug', on, vscode.ConfigurationTarget.Global);
			if (on) output.show(true);
			void vscode.window.showInformationMessage(on ? 'MIDI messages now show in Output > strdltn.' : 'MIDI messages no longer show in the Output.');
		}),
	);
	if (!vscode.env.remoteName) void midi.listPorts();
	/** Evaluates the song again where it plays, so a mute, a solo or a new knob is heard at once. */
	const evaluateIfPlaying = (document: vscode.TextDocument) => {
		for (const session of sessions) if (session.document === document && session.ready && session.started) session.play();
	};
	const toggleChain = async (document: vscode.TextDocument, chain: number, button: 'mute' | 'solo') => {
		const text = lf(document.getText());
		const change = labelEdit(text, chain, button);
		if (!change) return;
		const from = lineColumn(text, change.from);
		const to = lineColumn(text, change.to);
		const edit = new vscode.WorkspaceEdit();
		edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		if (await vscode.workspace.applyEdit(edit)) evaluateIfPlaying(document);
	};
	const knobs = new KnobLearn(midi, output, evaluateIfPlaying, toggleChain);
	context.subscriptions.push(knobs);
	const LIMITER_KEY = 'strdltn.masterLimiter';
	let limiterOn = context.globalState.get<boolean>(LIMITER_KEY, false);
	const setMasterLimiter = (on: boolean) => {
		limiterOn = on;
		void context.globalState.update(LIMITER_KEY, on);
		for (const session of sessions) session.setLimiter(on);
	};

	// Before the Mixer: its first read asks for the automation buttons of Music Controls.
	const automation = new Automation(context, output, { evaluate: evaluateIfPlaying });
	context.subscriptions.push(automation);
	const mixer = new MixerView(context, output, {
		reveal: (document, offset) => {
			void revealOffset(document, offset);
			// A click on a strip's name: the Rack shows that part.
			rack.selectOffset(document, offset);
		},
		moveSlider: (document, index, from, value) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			session?.moveSlider(index, from, value);
			return !!session;
		},
		evaluate: evaluateIfPlaying,
		learnKnob: (document, from) => knobs.learn(document, from, true),
		transport: (document, action) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			if (session) return transportOn(session, action);
			// No engine has the song yet: open it and do it there, as the buttons of its title would.
			if (action !== 'stop') void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand(`strdltn.${action}`));
		},
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		busy: (document) => {
			const of = [...sessions].filter((s) => s.document === document);
			return { recording: of.some((s) => s.recording), rendering: of.some((s) => s.rendering) };
		},
		controls: (state) => browser.setControls(state),
		setLimiter: setMasterLimiter,
		limiterEnabled: () => limiterOn,
		hasError: (document) => [...sessions].some((s) => s.document === document && !!s.error),
		seek: (document, cycle) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			session?.seek(cycle);
		},
		dropItem: (document, info) => dropOntoDocument(document, lf(document.getText()).length, info),
		pointerEntered: (document) => browser.pointerEntered(() => void dropOntoDocument(document, lf(document.getText()).length, {})),
		automation: (document, action) => {
			if (action === 'record') automation.setArmed(!automation.armed);
			else if (document) void automation.reenable(document);
		},
		automationState: (document) => ({ armed: automation.armed, overridden: !!document && automation.view(document).overridden }),
	});
	// The Mixer docks in the bottom panel or floats in a window of its own. See "Dock and float" in doc/DAW-PLAN.md.
	// The Devices view keeps no page while hidden: a hidden page draws nothing, and the worklet stops at the frame it
	// waits an answer for. A new page asks for frames again.
	const devices = new DevicesView(context, output, (text) => insertText(text), evaluateIfPlaying);
	const rack = new RackHost(context, {
		front: () => mixer.front(),
		moveSlider: (_document, index, value) => mixer.moveSlider(index, value),
		evaluate: evaluateIfPlaying,
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		spectrum: (document, labels) => {
			for (const session of sessions) session.spectrum(session.document === document ? labels : []);
		},
		reveal: (document, offset) => void revealOffset(document, offset),
		post: (message) => devices.postView(message),
		openClip: (document, chain) => void openClip(document, chain),
		preview: (name) => previewSound(name, 0),
		drumMachines: (sounds) => drumMachinesWith(browser.all(), sounds),
		captureCC: () => midi.captureCC(10_000),
	});
	devices.setRack(rack);
	context.subscriptions.push(midi.onPorts((ports) => rack.setMidiPorts(ports)));
	const hotSwap = new HotSwap(output, {
		items: () => browser.all(),
		evaluate: evaluateIfPlaying,
		undoGroup: (document, on) => mixer.undoGroup(document, on),
		undoDepth: (document) => mixer.undoDepth(document),
		show: (view) => void browser.setHotSwap(view),
	});
	/** Locks the hot-swap at the cursor of the song the user works in, picked as an insert picks it. */
	const hotSwapAtCursor = async (): Promise<boolean> => {
		const native = vscode.window.activeTextEditor;
		const strudel = activeEditorSession() ?? (isStrudel(native) ? undefined : lastSession('editor'));
		if (strudel) {
			const offset = await strudel.askCursor();
			if (offset !== undefined) return hotSwap.start(strudel.document, offset);
		}
		const editor = isStrudel(native) ? native : vscode.window.visibleTextEditors.find(isStrudel);
		if (editor) return hotSwap.start(editor.document, lf(editor.document.getText(new vscode.Range(new vscode.Position(0, 0), editor.selection.active))).length);
		void vscode.window.showInformationMessage('strdltn: open a .strudel song and put the cursor on a sound to hot-swap it.');
		return false;
	};
	const mixerPlace = new Place(mixer, { viewId: 'strdltn.mixer', tabType: 'strdltn.mixerTab', title: 'strdltn::Faders', contextKey: 'strdltn.mixerFloating' });
	/** Answers of the engines to `clipQuery`, by id. */
	const clipAnswers = new Map<number, (haps: ClipHap[] | undefined) => void>();
	let clipQueryId = 0;
	const clips = new ClipEditors(context, output, {
		query: (document, label, from, cycles) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			const id = ++clipQueryId;
			if (!session?.clipQuery(id, label, from, cycles)) return Promise.resolve(undefined);
			return new Promise((resolve) => {
				const timer = setTimeout(() => {
					clipAnswers.delete(id);
					resolve(undefined);
				}, 3000);
				clipAnswers.set(id, (haps) => {
					clearTimeout(timer);
					clipAnswers.delete(id);
					resolve(haps);
				});
			});
		},
		evaluate: evaluateIfPlaying,
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		play: (document) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			if (session) return session.play();
			void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand('strdltn.play'));
		},
		listen: (input) => midi.listenInputs(input),
		renderMidi: (document, label) => void midiExport.render(document, { part: label }),
		surface: (title) => devices.clip.open(title),
	});
	// Recording into a clip hears every open input, and the clip tabs list the inputs.
	context.subscriptions.push(
		midi.onInput((message) => clips.midiIn(message.port, message.bytes, message.at)),
		midi.onPorts((ports) => clips.setInputs(ports.inputs)),
	);
	/** The engine of a song for Render to .mid: a tab that has it, else the song opened in the Strudel editor. */
	const engineFor = async (document: vscode.TextDocument): Promise<Session | undefined> => {
		let session = [...sessions].find((s) => s.document === document && s.ready) ?? [...sessions].find((s) => s.document === document);
		if (!session) {
			await vscode.commands.executeCommand('vscode.openWith', document.uri, EDITOR_VIEW_TYPE);
			session = [...sessions].find((s) => s.document.uri.toString() === document.uri.toString());
		}
		for (let i = 0; session && !session.ready && i < 300; i++) await new Promise((resolve) => setTimeout(resolve, 100));
		return session?.ready ? session : undefined;
	};
	const midiExport = new MidiExport(output, engineFor);
	/** Answers of the engines to `tutorialQuery`, by id. */
	const tutorialAnswers = new Map<number, (answer: Extract<FromWebview, { type: 'tutorialHaps' }>) => void>();
	let tutorialQueryId = 0;
	const tutorial = new TutorialGame(context, output, {
		probe: async (document, cycles) => {
			const session = await engineFor(document);
			const id = ++tutorialQueryId;
			if (!session?.tutorialQuery(id, cycles)) return undefined;
			// A first evaluation loads the default sound packs first; 20 s is the wait of a slow network.
			const answer = await new Promise<Extract<FromWebview, { type: 'tutorialHaps' }> | undefined>((resolve) => {
				const timer = setTimeout(() => {
					tutorialAnswers.delete(id);
					resolve(undefined);
				}, 20000);
				tutorialAnswers.set(id, (a) => {
					clearTimeout(timer);
					tutorialAnswers.delete(id);
					resolve(a);
				});
			});
			if (!answer) return undefined;
			return { code: lf(document.getText()), cycles, cps: answer.cps, parts: answer.parts ?? [], ...(answer.error ? { error: answer.error } : {}), ...(answer.errorFrom !== undefined ? { errorFrom: answer.errorFrom } : {}) };
		},
		sendHud: (document, hud: TutorialHud | null) => {
			for (const session of sessions) if (session.document === document && session.mode === 'editor') session.tutorialHud(hud);
		},
		itemsChanged: () => browser.setTutorial(tutorial.items()),
		hasPage: (uri) => [...sessions].some((s) => s.mode === 'editor' && s.document.uri.toString() === uri.toString()),
	});
	context.subscriptions.push(tutorial);
	browser.setTutorial(tutorial.items());
	/** The editor of a part over the Devices view, with the part's Rack under it. */
	const openClip = (document: vscode.TextDocument, chain: number, from?: number, clip?: string) => {
		rack.select(document, chain);
		return clips.open(document, chain, from, clip);
	};
	/** The part under the cursor of the song in front, in either editor. */
	const openClipAtCursor = () => {
		const native = vscode.window.activeTextEditor;
		if (native?.document.languageId === 'strudel') {
			const text = native.document.getText(new vscode.Range(new vscode.Position(0, 0), native.selection.active));
			const chain = clips.chainAt(native.document, lf(text).length);
			if (chain !== undefined) return void openClip(native.document, chain);
		}
		const session = [...sessions].find((s) => s.panel.active && s.mode === 'editor');
		if (session) return session.askClipAtCursor();
		void vscode.window.showInformationMessage('strdltn: put the cursor on a part of a song to open its clip.');
	};
	/** strdltn::Arrangement is open: the engines sample their parts after each evaluation. */
	let arrangementOpen = false;
	const arrangement = new ArrangementView(context, output, {
		want: (on) => {
			arrangementOpen = on;
			for (const session of sessions) session.wantActivity(on);
		},
		seek: (document, cycle) => [...sessions].find((s) => s.document === document && s.ready)?.seek(cycle),
		launch: (document, section) => {
			const session = [...sessions].find((s) => s.document === document && s.ready && s.started);
			session?.launch(section);
			return !!session;
		},
		launchClip: (document, launch) => {
			const session = [...sessions].find((s) => s.document === document && s.ready && s.started);
			session?.launchClip(launch);
			return !!session;
		},
		toggleChain: (document, chain, button) => toggleChain(document, chain, button),
		openClip: (document, chain, bar, clip) => void openClip(document, chain, bar, clip),
		reveal: (document, offset) => void revealOffset(document, offset),
		evaluate: evaluateIfPlaying,
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		play: (document) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			if (session) return session.play();
			void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand('strdltn.play'));
		},
		automation: (document) => automation.view(document),
		automationPoints: (document, key, points) => automation.setPoints(document, key, points),
		automationOn: (document, key, on) => automation.setOn(document, key, on),
		automationReenable: (document) => automation.reenable(document),
	});
	context.subscriptions.push(
		automation.onDidChange((uri) => {
			mixer.refreshControls();
			arrangement.automationChanged(uri);
		}),
	);
	const diagnostics = vscode.languages.createDiagnosticCollection('strdltn');
	// Right side, beside the language of the file: it is about the file in front.
	const status = vscode.window.createStatusBarItem('strdltn.status', vscode.StatusBarAlignment.Right, 101);
	status.name = 'strdltn';
	status.command = 'strdltn.togglePlay';
	// The item cannot be asked whether it shows. The test wants to know.
	let statusVisible = false;
	const showStatus = (visible: boolean) => {
		statusVisible = visible;
		if (visible) status.show();
		else status.hide();
	};
	const host: SessionHost = {
		output,
		packs,
		firmwareCache,
		midi,
		diagnostics,
		onDispose: (session) => {
			sessions.delete(session);
			devices.forget(session);
			if (session.viewMode !== 'strudel') arrangement.setPage(session.document.uri.toString(), undefined);
			updateStatus();
		},
		// Every engine loads the same packs, so the list of the engine that spoke last is the list.
		onScopes: (document, scopes) => mixer.setScopes(document, scopes),
		onClock: (document, clock) => {
			clips.setClock(document, clock);
			mixer.setClock(document, clock);
			arrangement.setClock(document, clock);
			automation.setClock(document, clock);
		},
		onActivity: (document, report) => arrangement.setActivity(document, report),
		activityWanted: () => arrangementOpen,
		onJump: (document, jump) => arrangement.setJump(document, jump),
		onClipLaunches: (document, launches) => arrangement.setClipLaunches(document, launches),
		limiterEnabled: () => limiterOn,
		onSliderLive: (document, from, value) => {
			rack.sliderLive(document, from, value);
			mixer.sliderLive(document, from, value);
			automation.sliderLive(document, from, value);
		},
		onKnobGhost: (document, from, value) => mixer.knobGhost(document, from, value),
		onKnobLearn: (document, from, toggle) => knobs.learn(document, from, toggle),
		onToggleChain: toggleChain,
		onOpenClip: (document, chain) => void openClip(document, chain),
		onViewMode: (session, mode) => {
			arrangement.setPage(session.document.uri.toString(), mode === 'strudel' ? undefined : (message) => session.arrangement(message));
			viewModes.follow();
		},
		onArrangement: (session, message) => arrangement.fromPage(message, session.viewMode === 'session' ? 'session' : 'arrangement'),
		onViewJump: (session, offset) => viewModes.jumped(session.document, offset),
		functionDoc: (name) => findFunction(browser.functionDocs(), name),
		onEvaluated: (session) => clips.evaluated(session.document),
		onClipHaps: (_session, id, haps) => clipAnswers.get(id)?.(haps),
		onMidiHaps: (_session, answer) => midiExport.answer(answer),
		onReady: (session) => {
			if (session.mode === 'editor') tutorial.pageReady(session.document);
		},
		onTutorial: (session, action) => void tutorial.action(session.document, action),
		onTutorialHaps: (_session, answer) => tutorialAnswers.get(answer.id)?.(answer),
		onTutorialView: (session, view) => tutorial.viewReported(session.document, view),
		onTutorialPlace: (place) => tutorial.setPlace(place),
		onDrop: (document, offset, info) => dropOntoDocument(document, offset, info),
		onPointerEnter: (document, offset) => browser.pointerEntered(() => void dropOntoDocument(document, offset, {})),
		onWantEmuWasm: () => market.emuWasmFile().catch(() => undefined),
		onFirmwareStoreRead: (session, firmware) => firmwareStore.read(session.document.uri, firmware),
		onFirmwareStore: (session, firmware, name, data) => void firmwareStore.write(session.document.uri, firmware, name, data),
		onDevices: (session, list) => devices.setDevices(session, list),
		onFrame: (session, key, px, values) => devices.frame(session, key, px, values),
		onSpectrum: (session, chain, bins, wave) => rack.spectrumFrame(session.document, chain, bins, wave),
		onCaret: (session, offset, anchor) => rack.selectRanges(session.document, [{ from: anchor, to: offset }]),
		onAudio: async (session, kind, wav, info) => {
			try {
				const files = await saveAudio(session.document.uri, kind, wav);
				const clipped = info.peak !== undefined && info.peak > 1 ? `, clipped: it peaked at ${info.peak.toFixed(2)} of full scale` : '';
				output.appendLine(`${kind}: ${files.map((f) => vscode.workspace.asRelativePath(f)).join(', ')} (${info.seconds.toFixed(1)} s${clipped})`);
				void songs.refresh();
				const name = files[0].path.split('/').pop();
				void vscode.window.showInformationMessage(`strdltn: ${kind === 'render' ? 'rendered' : 'recorded'} ${name} and its .mp3 (${info.seconds.toFixed(1)} s${clipped})`, 'Play', 'Reveal').then((choice) => {
					if (choice === 'Play') void vscode.commands.executeCommand('vscode.open', files[0]);
					if (choice === 'Reveal') void vscode.commands.executeCommand('revealInExplorer', files[0]);
				});
			} catch (error) {
				void vscode.window.showErrorMessage(`strdltn: could not write the ${kind === 'render' ? 'render' : 'recording'}: ${(error as Error).message}`);
			}
		},
		onSounds: (list) => {
			browser.setSounds(list);
			rememberSoundsSoon(list);
		},
		onState: (session) => {
			// A song that starts brings the Mixer to the front: while
			// it plays, that is where its levels are. Not when the Arrangement or the Devices
			// tab is in front: a scene launched from a stopped song starts it, and the view the
			// click was in must stay.
			mixer.setPlaying(session.document, session.started);
			rack.playingChanged(session.document);
			arrangement.setPlaying(session.document, session.started);
			clips.setPlaying(session.document, session.started);
			automation.setPlaying(session.document, [...sessions].some((s) => s.document === session.document && s.started));
			if (session.started && !playing.has(session)) {
				playing.add(session);
				if (!arrangement.visible && !devices.visible) void mixerPlace.reveal();
			} else if (!session.started) playing.delete(session);
			updateStatus();
			updatePanels();
		},
	};
	/** The sessions that played at the last state report, to see a song start. */
	const playing = new Set<Session>();

	const find = (uri: vscode.Uri, mode: Session['mode']) =>
		[...sessions].find((s) => s.mode === mode && s.document.uri.toString() === uri.toString());
	const activeEditorSession = () => [...sessions].find((s) => s.mode === 'editor' && s.panel.active);
	/** The session the user was in last. Focus is in a side bar view when this is asked. */
	const lastSession = (mode?: Session['mode']) =>
		[...sessions].filter((s) => !mode || s.mode === mode).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
	const isStrudel = (editor: vscode.TextEditor | undefined): editor is vscode.TextEditor => editor?.document.languageId === 'strudel';
	const viewModes = new ViewModes({ frontPage: activeEditorSession, pageOf: (uri) => find(uri, 'editor'), toggleEditor: () => toggleMode(), toggleDetail: () => void vscode.commands.executeCommand('strdltn.clip.open') });
	context.subscriptions.push(registerFunctionHover(() => browser.functionDocs()));
	context.subscriptions.push(viewModes, new PartShading({ foldInPage: (fold) => !!activeEditorSession()?.foldParts(fold) }));
	/**
	 * The session of the tab in front: the Strudel editor or the stage that is active, or
	 * the stage of the native editor that is active. Undefined in any other tab.
	 */
	const frontSession = () => {
		const native = vscode.window.activeTextEditor;
		return [...sessions].find((s) => s.panel.active) ?? (isStrudel(native) ? find(native.document.uri, 'stage') : undefined);
	};
	/** The Strudel editor in front, not a stage. */
	const frontEditor = () => [...sessions].find((s) => s.panel.active && s.mode === 'editor');
	/** A song that still plays in a tab that is not in front. The one the user was in last. */
	const playingElsewhere = () =>
		[...sessions].filter((s) => s.started).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];

	context.subscriptions.push(
		output,
		vscode.window.registerCustomEditorProvider(
			EDITOR_VIEW_TYPE,
			{
				resolveCustomTextEditor(document, panel) {
					// The Strudel editor replaces the stage of the same file. Two engines on
					// one file would play the pattern twice.
					find(document.uri, 'stage')?.panel.dispose();
					sessions.add(new Session(context, document, panel, 'editor', host));
					updateStatus();
				},
			},
			// Without retainContextWhenHidden the webview is destroyed when its tab is
			// hidden, and the sound stops with it.
			{ webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false },
		),
		// The Browser keeps its page while hidden, so its filters and open headings survive a
		// switch to another side bar.
		vscode.window.registerWebviewViewProvider('strdltn.browser', browser.provider('library'), { webviewOptions: { retainContextWhenHidden: true } }),
		// The Mixer keeps its page too, so its strips stay unfolded behind the Terminal tab.
		vscode.window.registerWebviewViewProvider('strdltn.mixer', mixerPlace, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.window.registerWebviewViewProvider('strdltn.devices', devices),
		// Not kept while hidden: the host holds the mode and the sampling, and a new page gets them on `ready`.
		vscode.window.registerWebviewViewProvider('strdltn.arrangement', arrangement),
		vscode.window.registerWebviewViewProvider('strdltn.session', arrangement),
		vscode.commands.registerCommand('strdltn.automation.record', () => automation.setArmed(!automation.armed)),
		vscode.commands.registerCommand('strdltn.automation.reenable', () => {
			const document = mixer.front();
			if (document) return automation.reenable(document);
		}),
		vscode.commands.registerCommand('strdltn.clip.open', openClipAtCursor),
		vscode.commands.registerCommand('strdltn.clip.openLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg?.uri) return openClipAtCursor();
			const document = await vscode.workspace.openTextDocument(arg.uri);
			const line = document.lineAt(arg.lineNumber - 1);
			const offset = lf(document.getText(new vscode.Range(new vscode.Position(0, 0), new vscode.Position(line.lineNumber, line.firstNonWhitespaceCharacterIndex)))).length;
			const chain = clips.chainAt(document, offset);
			if (chain === undefined) return void vscode.window.showInformationMessage('strdltn: this line is not part of a melody or drum part.');
			openClip(document, chain);
		}),
		// The stage plays here, so it keeps its page (and its sound) while another tab of the panel is in front.
		vscode.window.registerWebviewViewProvider(VISUALS_VIEW, visuals, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.commands.registerCommand('strdltn.mixer.float', () => mixerPlace.float()),
		vscode.commands.registerCommand('strdltn.mixer.dock', () => mixerPlace.dock()),
		diagnostics,
		status,
		vscode.window.onDidChangeActiveTextEditor(() => updateStatus()),
		vscode.commands.registerCommand('strdltn.focusSearch', () => browser.focusSearch()),
		vscode.commands.registerCommand('strdltn.refreshBrowser', () =>
			Promise.all([browser.refresh(), ...[...sessions].flatMap((s) => [s.refreshSamples(), s.refreshFirmware()])]),
		),
		vscode.workspace.onDidChangeWorkspaceFolders(() => browser.refresh()),

		vscode.commands.registerCommand('strdltn.record', async () => {
			const session = await readySession();
			if (session) transportOn(session, 'record');
		}),
		vscode.commands.registerCommand('strdltn.render', async () => {
			const session = await readySession();
			if (session) transportOn(session, 'render');
		}),
		// The Command Palette and the title buttons of the Faders and Arrangement views: the whole song in front.
		vscode.commands.registerCommand('strdltn.renderMidi', async (arg?: { uri?: vscode.Uri | string; part?: string; cycles?: number }) => {
			const document = await songForMidi(arg?.uri);
			if (!document) return void vscode.window.showInformationMessage('strdltn: open a .strudel song to render it to .mid.');
			return midiExport.render(document, { part: arg?.part, cycles: arg?.cycles });
		}),
		vscode.commands.registerCommand('strdltn.play', async () => {
			const session = activeEditorSession() ?? (await stageForActiveTextEditor()) ?? onlySession();
			session?.play();
		}),
		// Stop is for the song in front. With nothing playing there, it is for the song
		// that plays in another tab, so the key always ends a sound you hear.
		vscode.commands.registerCommand('strdltn.stop', () => {
			browser.stopPreview();
			gallery.stopPreview();
			midi.stopPreview();
			const front = frontSession();
			(front?.started ? front : (playingElsewhere() ?? front))?.stop();
		}),
		vscode.commands.registerCommand('strdltn.stopAll', () => {
			browser.stopPreview();
			gallery.stopPreview();
			midi.stopPreview();
			sessions.forEach((s) => s.stop());
		}),
		// Dropping a synth, firmware, drum or snippet from the Browser onto the native VS Code editor.
		vscode.languages.registerDocumentDropEditProvider('strudel', {
			async provideDocumentDropEdits(document, position, dataTransfer) {
				const mime = dataTransfer.get(DROP_MIME);
				let id: string | undefined;
				let index: number | undefined;
				if (mime) {
					try {
						const parsed = JSON.parse(await mime.asString()) as { id?: string; index?: number };
						id = parsed.id;
						index = parsed.index;
					} catch {
						// Fall back to lastDrag below.
					}
				}
				const resolved = browser.resolveDrop(id, index);
				if (!resolved) return undefined;
				const { item } = resolved;
				if (item.kind === 'firmware' && item.available) {
					await market.install(item.id.slice('firmware:'.length));
				}
				const text = lf(document.getText());
				const offset = textOffset(text, position);
				const midiPort = item.kind === 'firmware' && item.runtime === 'hardware' ? midi.findOutput('fm-1') : undefined;
				const changes = dropEdits(item, text, offset, resolved.index, { midiPort });
				const edit = new vscode.WorkspaceEdit();
				if (item.kind === 'firmware' && item.runtime === 'hardware') {
					const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === item.id.slice('firmware:'.length));
					const mapLoad = profile ? midimapLoadEdit(text, profile) : undefined;
					if (mapLoad) {
						const p = lineColumn(text, mapLoad.offset);
						edit.insert(document.uri, new vscode.Position(p.line, p.character), mapLoad.text);
					}
				} else if (item.kind === 'firmware' && !item.available && item.runtime !== 'fwsc' && item.url) {
					const load = firmwareLoadEdit(text, item.url);
					if (load) {
						const p = lineColumn(text, load.offset);
						edit.insert(document.uri, new vscode.Position(p.line, p.character), load.text);
					}
				}
				for (const change of changes) {
					const from = lineColumn(text, change.from);
					const to = lineColumn(text, change.to);
					edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
				}
				const drop = new vscode.DocumentDropEdit('');
				drop.additionalEdit = edit;
				return drop;
			},
		}),
		// The click on the status bar item.
		vscode.commands.registerCommand('strdltn.togglePlay', () => {
			const session = frontSession() ?? (isStrudel(vscode.window.activeTextEditor) ? undefined : playingElsewhere());
			if (session?.started) return session.stop();
			return vscode.commands.executeCommand('strdltn.play');
		}),
		vscode.commands.registerCommand('strdltn.hotSwap', () => hotSwapAtCursor()),
		vscode.commands.registerCommand('strdltn.tutorial.open', async (arg?: string | { id?: string }) => {
			let id = typeof arg === 'string' ? arg : arg?.id;
			if (!id) {
				const progress = tutorial.state().progress.stages;
				const pick = await vscode.window.showQuickPick(
					STAGES.map((s) => ({ label: `${s.chapter}.${s.index} ${s.title}`, description: progress[s.id] ? '*'.repeat(progress[s.id].stars) : '', detail: s.brief, id: s.id })),
					{ title: 'strdltn: Play a tutorial stage', matchOnDetail: true },
				);
				id = pick?.id;
			}
			if (id) await tutorial.open(id);
		}),
		// Ctrl+Alt+V. In the Strudel editor its page plays the code first, as the HUD's Verify button does.
		vscode.commands.registerCommand('strdltn.tutorial.verify', async () => {
			const front = frontEditor();
			if (front && tutorial.stageOf(front.document)) return front.tutorialVerify();
			const native = vscode.window.activeTextEditor;
			if (native && tutorial.stageOf(native.document)) return void (await tutorial.verify(native.document));
			void vscode.window.showInformationMessage('strdltn: Verify works in a tutorial stage. Run "strdltn: Play a tutorial stage" to start one.');
		}),
		vscode.commands.registerCommand('strdltn.newTrack',(arg?: { group?: string }) => browser.newTrack(typeof arg?.group === 'string' ? arg.group : undefined)),
		vscode.commands.registerCommand('strdltn.clearFirmwareCache', () => clearFirmwareCache(true)),
		vscode.commands.registerCommand('strdltn.showPackCache', showPackCache),
		vscode.commands.registerCommand('strdltn.clearPackCache', clearPackCache),
		vscode.commands.registerCommand('strdltn.openStage', () => stageForActiveTextEditor()),
		vscode.commands.registerCommand('strdltn.toggleMode', toggleMode),
		// VS Code's editing keys in the Strudel editor. Upstream's CodeMirror binds none of
		// these keys (Ctrl+F, Ctrl+H, Ctrl+G, Ctrl+D, Ctrl+Shift+L), so the key leaves the webview and VS Code runs these, bound under
		// `activeCustomEditorId == strdltn.editor`. A user rebinds them like any command.
		knobs.onLearning(({ document, from }) => {
			for (const session of sessions) if (session.document === document) session.knobLearning(from);
			mixer.knobLearning(document, from);
		}),
		// Ctrl+Alt+K: the Strudel editor knows its own cursor; the native editor's is here.
		vscode.commands.registerCommand('strdltn.knobLearn', () => {
			const editor = frontEditor();
			if (editor) return editor.knobLearn();
			const native = vscode.window.activeTextEditor;
			if (isStrudel(native)) return knobs.learnAtOffset(native.document, native.document.offsetAt(native.selection.active));
		}),
		// The line number menu and M / S / C hover links of the native editor.
		vscode.commands.registerCommand('strdltn.knobLearnLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.learnLine(document, arg.lineNumber - 1, true);
		}),
		vscode.commands.registerCommand('strdltn.knobLearnAtLine', async (arg?: { uri: string; from: number; toggle?: boolean }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(arg.uri));
			return knobs.learn(document, arg.from, arg.toggle ?? true);
		}),
		vscode.commands.registerCommand('strdltn.toggleChainLine', async (arg?: { uri: string; chain: number; button: 'mute' | 'solo' }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(arg.uri));
			return toggleChain(document, arg.chain, arg.button);
		}),
		vscode.commands.registerCommand('strdltn.muteChainLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.toggleChainAtLine(document, arg.lineNumber - 1, 'mute');
		}),
		vscode.commands.registerCommand('strdltn.soloChainLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.toggleChainAtLine(document, arg.lineNumber - 1, 'solo');
		}),
		...(['find', 'replace', 'gotoLine', 'selectNextMatch', 'selectAllMatches'] as const).map((action) =>
			vscode.commands.registerCommand(`strdltn.editor.${action}`, () => frontEditor()?.editorAction(action)),
		),

		// The Browser calls these itself. They stay commands for keybindings and for the test,
		// with a sound or a snippet given by name.
		vscode.commands.registerCommand('strdltn.previewSound', (arg: { sound: { name: string }; index?: number }) => previewSound(arg.sound.name, arg.index ?? 0)),
		vscode.commands.registerCommand('strdltn.insertSound', (arg: { sound: { name: string } }) => insertText(arg.sound.name)),
		// The header of a snippet describes it. Only the code goes into the song.
		vscode.commands.registerCommand('strdltn.insertSnippet', (snippet: { name: string }) => {
			const found = snippets.find(snippet.name);
			if (found) return insertText(found.code);
		}),
		vscode.commands.registerCommand('strdltn.runNativeFm1', async (id?: string) => {
			if (typeof id === 'string' && id) {
				await nativeFm1.toggle(id);
				return;
			}
			const picks = [
				{ label: 'SHRUB (native fm1-live JIT)', id: 'shrub', description: 'Run your SHRUB .fwsc natively at 240 MHz' },
				...firmwareLibrary
					.all()
					.filter((fw) => fw.runtime === 'fwsc')
					.map((fw) => ({ label: fw.name, id: fw.id, description: `Installed .fwsc (${fw.path})` })),
			];
			const chosen = await vscode.window.showQuickPick(picks, { placeHolder: 'Choose an FM-1 .fwsc firmware to run natively in fm1-live' });
			if (chosen) await nativeFm1.toggle(chosen.id);
		}),
		vscode.commands.registerCommand('strdltn.stopNativeFm1', () => nativeFm1.stopAll()),
		vscode.commands.registerCommand('strdltn.manageFirmwareRepos', () => market.manageRepos()),
		vscode.commands.registerCommand('strdltn.installAllFirmwares', () => market.installAll()),
		vscode.commands.registerCommand('strdltn.flashFm1Hardware', (id?: string) => fm1Flasher.flash(typeof id === 'string' ? id : undefined)),
		vscode.commands.registerCommand('strdltn.openSynthsGallery', () => gallery.open('all')),
		vscode.commands.registerCommand('strdltn.openWelcome', () => welcome.open()),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration('strdltn.experimental.fm1Flash')) {
				const on = vscode.workspace.getConfiguration('strdltn').get<boolean>('experimental.fm1Flash', false);
				browser.setFlashEnabled(on);
				gallery.setFlashEnabled(on);
			}
		}),
		vscode.commands.registerCommand('strdltn.showVersion', () => vscode.window.showInformationMessage(identity)),
	);

	watchFolders();

	/**
	 * The status bar item says what the song in front does: loading, stopped, playing,
	 * waiting for a click, or an error in the code. It is hidden in a tab that is not a
	 * Strudel file, unless a song still plays in the background. Then it names that song.
	 */
	/**
	 * `strdltn.showPanels`, the `when` of the Faders, Devices, Arrangement and Visuals views (UX-12): shown while a
	 * `.strudel` file is in front (Strudel editor or native) or a song plays, hidden on other code, unless
	 * `strdltn.panels.autoHide` is off. The Strudel editor is a custom editor, so `activeTextEditor` is
	 * undefined there: the active tab says which file is in front.
	 */
	let panelsShown = true;
	function updatePanels(): void {
		const autoHide = vscode.workspace.getConfiguration('strdltn').get<boolean>('panels.autoHide', true);
		const tab = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
		const uri = tab instanceof vscode.TabInputCustom || tab instanceof vscode.TabInputText ? tab.uri : undefined;
		const strudelInFront = !!uri && uri.path.endsWith('.strudel');
		const show = !autoHide || strudelInFront || playing.size > 0;
		panelsShown = show;
		void vscode.commands.executeCommand('setContext', 'strdltn.showPanels', show);
	}

	function updateStatus(): void {
		const native = vscode.window.activeTextEditor;
		const front = frontSession();
		const session = front ?? (isStrudel(native) ? undefined : playingElsewhere());
		if (!session) {
			// A Strudel file in the native editor that has not played yet has no stage.
			if (!isStrudel(native)) return showStatus(false);
			status.text = '$(debug-stop) strdltn: stopped';
			status.tooltip = 'Click to play. A stage opens beside the code.';
			status.backgroundColor = undefined;
			return showStatus(true);
		}
		const name = session.document.uri.path.split('/').pop();
		const where = session === front ? '' : `${name} `;
		const { started, audio, needsClick } = session.state;
		let icon = started ? 'play' : 'debug-stop';
		let text = started ? 'playing' : 'stopped';
		if (!session.ready) [icon, text] = ['loading~spin', 'loading'];
		else if (needsClick) [icon, text] = ['mute', `click in the ${session.mode === 'stage' ? 'stage' : 'editor'} for sound`];
		else if (session.error) [icon, text] = ['error', started ? 'playing, error in the code' : 'error in the code'];
		status.text = `$(${icon}) strdltn: ${where}${text}`;
		status.tooltip = [
			`${name}: ${started ? 'playing' : 'stopped'}, audio ${audio}`,
			...(session.error ? [`Error: ${session.error}`] : []),
			...(needsClick ? ['A browser starts no sound without a click inside the page.'] : []),
			`Click to ${started ? 'stop' : 'play'}.`,
		].join('\n');
		status.backgroundColor = session.error ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
		showStatus(true);
	}

	// ---- the sound list between starts ----------------------------------------------
	//
	// The list lives in an engine, and an engine exists only while a .strudel file is
	// open. So the last list is kept in a file and shown at the next start, before any
	// file is open. The workspace keeps the whole list. A second copy without the
	// sounds that belong to one workspace (its own samples, the packs of its songs) is
	// for a workspace that has no list yet.

	const soundFiles = () => ({
		workspace: context.storageUri && vscode.Uri.joinPath(context.storageUri, 'sounds.json'),
		global: vscode.Uri.joinPath(context.globalStorageUri, 'sounds.json'),
	});
	let rememberTimer: ReturnType<typeof setTimeout> | undefined;
	let remembering: Promise<unknown> = Promise.resolve();
	function rememberSoundsSoon(list: SoundInfo[]): void {
		clearTimeout(rememberTimer);
		rememberTimer = setTimeout(() => {
			const write = async (file: vscode.Uri | undefined, kept: SoundInfo[]) => {
				if (!file) return;
				await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(file, '..'));
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(JSON.stringify(kept)));
			};
			const files = soundFiles();
			const shared = list.filter((sound) => sound.tag !== 'local' && !/^(github:|https:)/.test(sound.tag ?? ''));
			remembering = Promise.all([write(files.workspace, list), write(files.global, shared)]).catch((error: Error) =>
				output.appendLine(`sound list not kept: ${error.message}`),
			);
		}, 2000);
	}
	async function readSounds(): Promise<SoundInfo[]> {
		const files = soundFiles();
		for (const file of [files.workspace, files.global]) {
			if (!file) continue;
			try {
				const list = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(file)));
				if (Array.isArray(list)) return list;
			} catch {
				// Never written, or not readable. Try the next one.
			}
		}
		return [];
	}
	async function recallSounds(): Promise<void> {
		const list = await readSounds();
		// An engine may have answered while the file was read. Its list is the newer one.
		if (list.length && !browser.allSounds().length) browser.setSounds(list);
	}

	// ---- the cache of remote samples ------------------------------------------------

	const workspaceUris = () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);
	const describe = (usage: CacheUsage) =>
		`${formatBytes(usage.bytes)} in ${usage.files} files${usage.packs.length ? ` (${usage.packs.join(', ')})` : ''}`;

	async function showPackCache(): Promise<void> {
		const usage = await packs.usage(workspaceUris());
		if (!usage.files) return void vscode.window.showInformationMessage('The sample pack cache is empty.');
		const answer = await vscode.window.showInformationMessage(`Sample pack cache (.strdltn/cache): ${describe(usage)}.`, 'Clear cache');
		if (answer) await clearPackCache();
	}

	async function clearPackCache(): Promise<void> {
		if (packs.busy) return void vscode.window.showWarningMessage('A sample pack is being downloaded. Clear the cache when it is done.');
		const usage = await packs.usage(workspaceUris());
		if (!usage.files) return void vscode.window.showInformationMessage('The sample pack cache is empty.');
		const answer = await vscode.window.showWarningMessage(
			'Delete the sample pack cache?',
			{
				modal: true,
				detail: `${describe(usage)}, in .strdltn/cache. A song that loads a pack downloads it again the next time it is opened or edited. To stop that, turn off the setting strdltn.remoteSamples.cache.`,
			},
			'Delete',
		);
		if (answer !== 'Delete') return;
		await packs.clear(workspaceUris());
		void vscode.window.showInformationMessage(`Sample pack cache deleted: ${formatBytes(usage.bytes)}.`);
	}

	/**
	 * Empties the global firmware cache (the hub downloads, the pictures, the fm1-live runner, the flash files) after a
	 * confirmation. Firmwares installed in a project and the copies of `.strdltn/cache/firmware/` stay. fm1-live stops
	 * first, so its runner can be deleted on Windows.
	 */
	async function clearFirmwareCache(ask: boolean): Promise<{ before: { files: number; bytes: number }; after: { files: number; bytes: number }; kept: string[] }> {
		const before = await market.previews.usage();
		if (!before.files) {
			if (ask) void vscode.window.showInformationMessage('The firmware cache is empty.');
			return { before, after: before, kept: [] };
		}
		if (ask) {
			const answer = await vscode.window.showWarningMessage(
				'Delete the firmware cache?',
				{
					modal: true,
					detail: `${formatBytes(before.bytes)} in ${before.files} files: firmwares downloaded from the repositories, their pictures, the fm1-live runner and the flash files, in the extension's global storage. Firmwares installed in a project (firmware/) and the copies in .strdltn/cache/firmware/ stay. What is deleted is downloaded again when it is needed.`,
				},
				'Delete',
			);
			if (answer !== 'Delete') return { before, after: before, kept: [] };
		}
		nativeFm1.stopAll();
		const { kept } = await market.clearCache();
		const after = await market.previews.usage();
		output.appendLine(`firmware cache: ${formatBytes(before.bytes)} deleted${kept.length ? `, kept ${kept.join(', ')}` : ''}`);
		if (ask) void vscode.window.showInformationMessage(`Firmware cache deleted: ${formatBytes(before.bytes - after.bytes)}.${kept.length ? ` Not deleted: ${kept.join(', ')}.` : ''}`);
		return { before, after, kept };
	}

	/** Converts a VS Code line/character position into a `\n`-normalized character offset. */
	function textOffset(lfText: string, position: vscode.Position): number {
		let offset = 0;
		for (let line = 0; line < position.line && offset < lfText.length; line++) {
			const next = lfText.indexOf('\n', offset);
			if (next < 0) return lfText.length;
			offset = next + 1;
		}
		return Math.min(lfText.length, offset + position.character);
	}

	/** Expands a dragged Browser item into a full playable line at `offset` in the Strudel editor, installing Available firmwares automatically. */
	async function dropOntoDocument(document: vscode.TextDocument, offset: number, info: { id?: string; index?: number; text?: string }): Promise<void> {
		const resolved = browser.resolveDrop(info.id, info.index);
		const text = lf(document.getText());
		if (!resolved) {
			if (!info.text) return;
			const p = lineColumn(text, Math.max(0, Math.min(text.length, offset)));
			const edit = new vscode.WorkspaceEdit();
			edit.insert(document.uri, new vscode.Position(p.line, p.character), info.text);
			await vscode.workspace.applyEdit(edit);
			return;
		}
		const { item } = resolved;
		if (item.kind === 'firmware' && item.available) {
			await market.install(item.id.slice('firmware:'.length));
			await Promise.all([...sessions].map((s) => s.refreshFirmware()));
		}
		const fresh = lf(document.getText());
		const midiPort = item.kind === 'firmware' && item.runtime === 'hardware' ? midi.findOutput('fm-1') : undefined;
		const changes = dropEdits(item, fresh, offset, resolved.index, { midiPort, trim: resolved.trim });
		const edit = new vscode.WorkspaceEdit();
		if (item.kind === 'firmware' && item.runtime === 'hardware') {
			const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === item.id.slice('firmware:'.length));
			const mapLoad = profile ? midimapLoadEdit(fresh, profile) : undefined;
			if (mapLoad) {
				const p = lineColumn(fresh, mapLoad.offset);
				edit.insert(document.uri, new vscode.Position(p.line, p.character), mapLoad.text);
			}
		} else if (item.kind === 'firmware' && !item.available && item.runtime !== 'fwsc' && item.url) {
			const load = firmwareLoadEdit(fresh, item.url);
			if (load) {
				const p = lineColumn(fresh, load.offset);
				edit.insert(document.uri, new vscode.Position(p.line, p.character), load.text);
			}
		}
		for (const change of changes) {
			const from = lineColumn(fresh, change.from);
			const to = lineColumn(fresh, change.to);
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		}
		if (await vscode.workspace.applyEdit(edit)) {
			evaluateIfPlaying(document);
		}
	}

	/** Inserts a real FM-1 hardware MIDI profile line plus its `midimaps(...)` header when missing. */
	async function insertHardware(id: string): Promise<void> {
		const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === id);
		if (!profile) return;
		const port = midi.findOutput('fm-1') ?? profile.defaultPort;
		const snippet = hardwareFirmwareCode(profile, port);
		const native = vscode.window.activeTextEditor;
		const target = activeEditorSession()?.document ?? (isStrudel(native) ? native.document : lastSession()?.document);
		if (target) {
			const text = lf(target.getText());
			const mapLoad = midimapLoadEdit(text, profile);
			if (mapLoad) {
				const p = lineColumn(text, mapLoad.offset);
				const edit = new vscode.WorkspaceEdit();
				edit.insert(target.uri, new vscode.Position(p.line, p.character), mapLoad.text);
				await vscode.workspace.applyEdit(edit);
			}
		}
		await insertText(snippet.code, snippet.name);
	}

	function previewSound(name: string, index: number): void {
		const session = activeEditorSession() ?? lastSession();
		// Samples and plain waves play in the Browser without this. What is left needs the
		// engine: soundfonts, supersaw, firmwares.
		if (!session) return void vscode.window.showInformationMessage(`"${name}" is played by the Strudel engine: open a .strudel file first.`);
		session.preview(name, index);
	}

	/**
	 * Inserts at the cursor of whichever editor the user is working in. The Strudel
	 * editor is a webview, so `activeTextEditor` is undefined while it is the active tab.
	 */
	async function insertText(text: string, bare?: string, argument?: InsertArgument, bank?: string): Promise<void> {
		const strudel = activeEditorSession();
		const native = vscode.window.activeTextEditor;
		if (strudel) return strudel.insert(text, bare, argument, bank);
		const applyNative = async (editor: vscode.TextEditor, selections: readonly vscode.Selection[]) => {
			const code = lf(editor.document.getText());
			const seen = new Set<string>();
			const edits = selections
				.flatMap((selection) => chooseInsertEdits(code, textOffset(code, selection.start), textOffset(code, selection.end), text, bare, argument, bank))
				.filter((e) => {
					const key = `${e.from}:${e.to}:${e.insert}`;
					if (seen.has(key)) return false;
					seen.add(key);
					return true;
				});
			await editor.edit((builder) => {
				for (const e of edits) {
					const from = lineColumn(code, e.from);
					const to = lineColumn(code, e.to);
					builder.replace(new vscode.Range(from.line, from.character, to.line, to.character), e.insert);
				}
			});
		};
		// Only into a Strudel file. A click in the Sounds view (before the Browser) while a
		// markdown file had the focus typed sound names into it, and nobody saw it happen.
		if (isStrudel(native)) return applyNative(native, native.selections);
		const last = lastSession('editor');
		if (last) return last.insert(text, bare, argument, bank);
		// A tab of ours is in front (the firmware screen), and the song is in the native editor beside it.
		const visible = vscode.window.visibleTextEditors.find(isStrudel);
		if (visible) return applyNative(visible, [visible.selection]);
		void vscode.window.showInformationMessage('Open a .strudel file to insert into.');
	}

	/** The song an insert goes into, picked as insertText picks it. */
	function insertTarget(): vscode.TextDocument | undefined {
		const native = vscode.window.activeTextEditor;
		return (activeEditorSession() ?? (isStrudel(native) ? undefined : lastSession('editor')))?.document ?? (isStrudel(native) ? native.document : vscode.window.visibleTextEditors.find(isStrudel)?.document);
	}

	/**
	 * A firmware's line at the cursor. A cached firmware plays only in a song that loads it, so when the song has no
	 * `firmware('<url>')` for it, that line goes in first, at the top (firmwareLoadEdit). Both editors follow a
	 * WorkspaceEdit, and the cursor moves with the text above it, so the line at the cursor still lands where it was.
	 */
	async function insertFirmware(text: string, bare: string, url?: string): Promise<void> {
		const document = insertTarget();
		if (url && document) {
			const code = lf(document.getText());
			const load = firmwareLoadEdit(code, url);
			if (load) {
				const at = lineColumn(code, load.offset);
				const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
				const edit = new vscode.WorkspaceEdit();
				edit.insert(document.uri, new vscode.Position(at.line, at.character), load.text.replace(/\n/g, eol));
				await vscode.workspace.applyEdit(edit);
			}
		}
		return insertText(text, bare);
	}

	/**
	 * Puts the cursor at an offset of a song: in its Strudel editor when it has one,
	 * else in the native editor, opened where the song already shows.
	 */
	async function revealOffset(document: vscode.TextDocument, offset: number): Promise<void> {
		const strudel = find(document.uri, 'editor');
		if (strudel) {
			strudel.panel.reveal(undefined, false);
			return strudel.select(offset);
		}
		const shown = vscode.window.visibleTextEditors.find((e) => e.document === document);
		const at = lineColumn(lf(document.getText()), offset);
		const position = new vscode.Position(at.line, at.character);
		await vscode.window.showTextDocument(document, { viewColumn: shown?.viewColumn, selection: new vscode.Range(position, position) });
	}

	/** New samples, snippets and songs show up without a reload. */
	function watchFolders(): void {
		// The Songs of the Browser are every .strudel file of the workspace, so it follows all
		// of them. Not changes: it shows names, and a save does not change a name.
		const songFiles = vscode.workspace.createFileSystemWatcher('**/*.strudel', false, true, false);
		// Renders and recordings show under Render in the Library, so a new .wav or .mp3 is looked at too.
		const audioFiles = vscode.workspace.createFileSystemWatcher('**/*.{wav,mp3}', false, true, false);
		let filesTimer: ReturnType<typeof setTimeout> | undefined;
		const filesChanged = () => {
			// A checkout or a copied folder fires one event per file.
			clearTimeout(filesTimer);
			filesTimer = setTimeout(() => void songs.refresh(), 300);
		};
		// The colors and tags of the project, when git or a hand edit changes the file.
		const indexFile = vscode.workspace.createFileSystemWatcher(`**/${INDEX_FILE}`);
		let indexTimer: ReturnType<typeof setTimeout> | undefined;
		const indexChanged = () => {
			clearTimeout(indexTimer);
			indexTimer = setTimeout(() => void browser.refresh(), 300);
		};
		context.subscriptions.push(
			songFiles,
			songFiles.onDidCreate(filesChanged),
			songFiles.onDidDelete(filesChanged),
			audioFiles,
			audioFiles.onDidCreate(filesChanged),
			audioFiles.onDidDelete(filesChanged),
			indexFile,
			indexFile.onDidCreate(indexChanged),
			indexFile.onDidChange(indexChanged),
		);
		let watchers: vscode.Disposable[] = [];
		let samplesTimer: ReturnType<typeof setTimeout> | undefined;
		const samplesChanged = () => {
			// Copying a folder of samples fires one event per file.
			clearTimeout(samplesTimer);
			samplesTimer = setTimeout(() => sessions.forEach((s) => void s.refreshSamples()), 500);
		};
		let firmwareTimer: ReturnType<typeof setTimeout> | undefined;
		const firmwareChanged = () => {
			clearTimeout(firmwareTimer);
			firmwareTimer = setTimeout(() => sessions.forEach((s) => void s.refreshFirmware()), 500);
		};
		const create = () => {
			watchers.forEach((w) => w.dispose());
			const configuration = vscode.workspace.getConfiguration('strdltn');
			const samplesWatcher = vscode.workspace.createFileSystemWatcher(`**/${configuration.get('samplesFolder', 'samples')}/**`);
			const libWatcher = vscode.workspace.createFileSystemWatcher(`**/${SnippetLibrary.folderName()}/**/*.strudel`);
			const firmwareWatcher = vscode.workspace.createFileSystemWatcher(`**/${configuration.get('firmwareFolder', 'firmware')}/**`);
			watchers = [
				samplesWatcher,
				libWatcher,
				firmwareWatcher,
				firmwareWatcher.onDidCreate(firmwareChanged),
				firmwareWatcher.onDidDelete(firmwareChanged),
				firmwareWatcher.onDidChange(firmwareChanged),
				samplesWatcher.onDidCreate(samplesChanged),
				samplesWatcher.onDidDelete(samplesChanged),
				libWatcher.onDidCreate(() => snippets.refresh()),
				libWatcher.onDidDelete(() => snippets.refresh()),
				// A saved edit can change the header, which the Browser shows.
				libWatcher.onDidChange(() => snippets.refresh()),
			];
		};
		create();
		context.subscriptions.push(
			{ dispose: () => watchers.forEach((w) => w.dispose()) },
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (!event.affectsConfiguration('strdltn')) return;
				create();
				samplesChanged();
				void snippets.refresh();
			}),
		);
	}

	/** Play, Stop, Record or Render on one engine. A render takes the song's `// @length`, else the setting. */
	function transportOn(session: Session, action: 'play' | 'stop' | 'record' | 'render'): void {
		if (action === 'play') return session.play();
		if (action === 'stop') return session.stop();
		if (action === 'record') return session.record();
		const fallback = vscode.workspace.getConfiguration('strdltn.render').get<number>('cycles', DEFAULT_RENDER_CYCLES);
		session.render(renderCycles(session.document.getText(), fallback));
	}

	/** The engine a command acts on, once its page is loaded: a record or render sent before then would be lost. */
	async function readySession(): Promise<Session | undefined> {
		const session = activeEditorSession() ?? (await stageForActiveTextEditor()) ?? onlySession();
		for (let i = 0; session && !session.ready && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 100));
		return session?.ready ? session : undefined;
	}

	/** The song a Render to .mid is for: the one named, else the song in front, else the song the user was in last. */
	async function songForMidi(uri?: vscode.Uri | string): Promise<vscode.TextDocument | undefined> {
		if (uri) return vscode.workspace.openTextDocument(typeof uri === 'string' ? vscode.Uri.parse(uri) : uri);
		const native = vscode.window.activeTextEditor;
		return frontSession()?.document ?? (native?.document.languageId === 'strudel' ? native.document : undefined) ?? lastSession()?.document;
	}

	function onlySession(): Session | undefined {
		return sessions.size === 1 ? [...sessions][0] : undefined;
	}

	/** A stage that is being opened. A second play in the meantime waits for it instead of opening another. */
	let openingStage: Promise<Session> | undefined;

	async function stageForActiveTextEditor(): Promise<Session | undefined> {
		const editor = vscode.window.activeTextEditor;
		if (!editor || editor.document.languageId !== 'strudel') return undefined;
		const existing = find(editor.document.uri, 'stage');
		if (existing) return existing;
		return (openingStage ??= openStage(editor).finally(() => (openingStage = undefined)));
	}

	/**
	 * Opens the stage of a file in strdltn::Visuals, the view in the panel next to the Mixer.
	 * The stage of another file that had the view stops. The focus goes back to the code.
	 */
	async function openStage(editor: vscode.TextEditor): Promise<Session> {
		const surface = await visuals.take();
		const session = new Session(context, editor.document, surface, 'stage', host);
		sessions.add(session);
		updateStatus();
		await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
		return session;
	}

	async function toggleMode(): Promise<void> {
		const strudel = activeEditorSession();
		const native = vscode.window.activeTextEditor;
		let uri: vscode.Uri;
		let target: string;
		let column: vscode.ViewColumn | undefined;
		if (strudel) {
			uri = strudel.document.uri;
			target = 'default';
			column = strudel.panel.viewColumn;
		} else if (native?.document.languageId === 'strudel') {
			uri = native.document.uri;
			target = EDITOR_VIEW_TYPE;
			column = native.viewColumn;
		} else {
			return;
		}
		await vscode.commands.executeCommand('vscode.openWith', uri, target, column);
		// openWith swaps the tab in place (measured in 1.130). If a build leaves the old
		// tab open, close it so the file is never shown twice.
		for (const group of vscode.window.tabGroups.all) {
			for (const tab of group.tabs) {
				const input = tab.input;
				const stale =
					target === 'default'
						? input instanceof vscode.TabInputCustom && input.viewType === EDITOR_VIEW_TYPE && input.uri.toString() === uri.toString()
						: input instanceof vscode.TabInputText && input.uri.toString() === uri.toString();
				if (stale) await vscode.window.tabGroups.close(tab, true);
			}
		}
	}

	const findDemoUri = async (): Promise<vscode.Uri | undefined> => {
		const listed = songs.all();
		const exact = listed.find((p) => /(^|\/)demo\.strudel$/i.test(p));
		if (exact) return songs.uri(exact);
		if (listed.length) return songs.uri(listed[0]);
		const found = await vscode.workspace.findFiles('**/demo.strudel', '**/.strdltn/**', 1);
		if (found.length) return found[0];
		const anySong = await vscode.workspace.findFiles('**/*.strudel', '**/.strdltn/**', 1);
		return anySong[0];
	};

	const playDemoSong = async (): Promise<void> => {
		const uri = await findDemoUri();
		if (uri) {
			await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR_VIEW_TYPE);
			for (let i = 0; i < 40; i++) {
				const session = find(uri, 'editor');
				if (session?.ready) {
					session.play();
					return;
				}
				await new Promise((resolve) => setTimeout(resolve, 120));
			}
			await vscode.commands.executeCommand('strdltn.play');
			return;
		}
		const starter = [
			'// @title Welcome Beat',
			'setcpm(124/4)',
			'',
			'// @color rose',
			'$kick: s("bd*4").bank("RolandTR909").gain(slider(0.85, 0, 1))',
			'',
			'// @color cyan',
			'$hats: s("hh*8").bank("RolandTR909").gain(slider(0.45, 0, 1))',
			'',
			'// @color violet',
			'$bass: note("c2 c2 eb2 g1").s("sawtooth").lpf(slider(720, 120, 4000)).gain(slider(0.6, 0, 1))',
			'',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ language: 'strudel', content: starter });
		await vscode.window.showTextDocument(doc, vscode.ViewColumn.Active);
		await vscode.commands.executeCommand('strdltn.play');
	};

	const welcome = new WelcomeScreen(context, {
		hasDemo: () => songs.all().some((p) => /(^|\/)demo\.strudel$/i.test(p)),
		hasProfile: () => Boolean(vscode.workspace.workspaceFolders?.length),
		runAction: async (action) => {
			switch (action) {
				case 'playDemo':
					return playDemoSong();
				case 'playTutorial':
					return void (await tutorial.open(tutorial.firstOpen().id));
				case 'tryFind':
					return browser.focusSearch();
				case 'tryMix':
					return mixerPlace.reveal();
				case 'tryDevices':
					return gallery.open('all');
				case 'tryMidi':
					await vscode.commands.executeCommand(`${BROWSER_VIEW}.focus`);
					browser.show({ category: 'midi' });
					return;
				case 'tryRender': {
					const session = frontSession() ?? lastSession();
					if (session) return transportOn(session, 'render');
					await playDemoSong();
					void vscode.window.showInformationMessage('Click Render in Browser Controls (or run "strdltn: Render audio") to export .wav and .mp3 files.');
					return;
				}
				case 'importProfile': {
					try {
						await vscode.commands.executeCommand('workbench.profiles.actions.importProfile');
					} catch {
						void vscode.window.showInformationMessage('Open Settings > Profiles > Import Profile... and select strdltn.code-profile.');
					}
					return;
				}
				case 'openManual':
					void vscode.env.openExternal(vscode.Uri.parse('https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf'));
					return;
			}
		},
	});
	context.subscriptions.push(welcome);

	// Last, when everything they use exists.
	void Promise.all([snippets.refresh(), songs.refresh()]).then(() => browser.start());
	void recallSounds();
	updateStatus();
	updatePanels();
	context.subscriptions.push(
		vscode.window.tabGroups.onDidChangeTabGroups(() => updatePanels()),
		vscode.window.tabGroups.onDidChangeTabs(() => updatePanels()),
		vscode.window.onDidChangeActiveTextEditor(() => updatePanels()),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration('strdltn.panels.autoHide')) updatePanels();
		}),
	);
	welcome.maybeShowOnStartup();

	return createApi({
		arrangement,
		automation,
		browser,
		clips,
		devices,
		firmwareLibrary,
		firmwareStore,
		hotSwap,
		market,
		midi,
		midiExport,
		mixer,
		mixerPlace,
		packs,
		rack,
		screen,
		sessions,
		snippets,
		songs,
		status,
		tutorial,
		welcome,
		identity,
		context,
		clearFirmwareCache,
		frontEditor,
		hotSwapAtCursor,
		readSounds,
		revealOffset,
		workspaceUris,
		panelsShown: () => panelsShown,
		statusVisible: () => statusVisible,
		remembering: () => remembering,
	});
}

export function deactivate(): void {}
