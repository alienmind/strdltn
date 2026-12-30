import * as vscode from 'vscode';
import { createApi, type ApiDeps, type StrdltnApi } from './api';
import { setupArrangement } from './arrangementSetup';
import { registerBrowser, setupBrowser } from './browserSetup';
import { ControlSurfaces } from './controlSurfaces';
import { clearFirmwareCache, registerCacheCommands, workspaceUris } from './cacheCommands';
import { setupClips } from './clipSetup';
import { identityOf, registerDiagnostics } from './diagnostics';
import { SongList } from './files';
import { FirmwareCache, FirmwareLibrary } from './firmware';
import { registerFirmwareCommands, setupFirmware } from './firmwareSetup';
import { FirmwareStore } from './firmwareStore';
import { showSideBarOnFirstOpen } from './firstOpen';
import { hotSwapAtCursor, setupHotSwap } from './hotSwapSetup';
import { registerKnobCommands } from './knobCommands';
import { MachineControls } from './machine';
import { MeasureAudio } from './measureAudio';
import { removeOldDownloads } from './nativeBinaries';
import { createMidi } from './midiNative';
import { registerMixer, setupMixer } from './mixerSetup';
import { PackCache } from './packs';
import type { Parts } from './parts';
import { setupRack } from './rackSetup';
import { createSessionHost } from './sessionHost';
import { setupEngine } from './engineSetup';
import { setupPlugins } from './plugins/setup';
import { SnippetLibrary } from './snippets';
import { SongEdits } from './songEdits';
import { SongSessions } from './songSessions';
import { SoundMemory } from './soundMemory';
import { SongStatus } from './statusBar';
import { Transport } from './transport';
import { setupTutorials } from './tutorialSetup';
import { VISUALS_VIEW, VisualsView } from './visuals';
import { watchFolders } from './watchers';
import { setupWelcome } from './welcomeSetup';
import { createAudioThread, setupThreads, threadReport } from './threadSetup';

export type { StrdltnApi };

export function activate(context: vscode.ExtensionContext): StrdltnApi {
	const p = createCore(context);
	const subscribe = (disposables: vscode.Disposable[]) => context.subscriptions.push(...disposables);
	subscribe(setupPlugins(p));
	subscribe(setupEngine(p));
	setupBrowser(p);
	subscribe(setupFirmware(p));
	subscribe(setupMixer(p));
	subscribe(setupRack(p));
	subscribe(setupHotSwap(p));
	subscribe(setupClips(p));
	setupTutorialParts(p);
	subscribe(setupArrangement(p));
	subscribe([(p.controlSurfaces = new ControlSurfaces(p))]);
	subscribe([
		p.transport.registerEditor(),
		...registerBrowser(p),
		...registerMixer(p),
		// The stage plays here, so it keeps its page (and its sound) while another tab of the panel is in front.
		vscode.window.registerWebviewViewProvider(VISUALS_VIEW, p.visuals, { webviewOptions: { retainContextWhenHidden: true } }),
		...p.transport.commands(),
		...p.edits.commands(),
		...registerKnobCommands(p),
		...registerCacheCommands(p),
		...registerFirmwareCommands(p),
		vscode.commands.registerCommand('strdltn.showVersion', () => vscode.window.showInformationMessage(p.identity)),
		registerDiagnostics(p.identity, p.output, p.midi, () => p.sessions.all, () => threadReport(p)),
		...p.measureAudio.commands(),
		...setupThreads(p),
		...watchFolders(p),
		...setupWelcome(p),
		...p.status.register(),
	]);
	start(p);
	return createApi(apiDeps(p));
}

export function deactivate(): void {}

/** The parts that need no other part, and the ones that only hold `p`. The setup steps of activate() add the rest. */
function createCore(context: vscode.ExtensionContext): Parts {
	const output = vscode.window.createOutputChannel('strdltn');
	const identity = identityOf(context);
	output.appendLine(identity);
	const firmwareCache = new FirmwareCache(output);
	const midi = createMidi(context, output);
	const sessions = new SongSessions();
	// Partial until activate() returns: see parts.ts.
	const p = {
		context,
		output,
		identity,
		sessions,
		packs: new PackCache(output),
		firmwareCache,
		firmwareLibrary: new FirmwareLibrary(firmwareCache),
		midi,
		snippets: new SnippetLibrary(),
		visuals: new VisualsView(output),
		songs: new SongList(),
		firmwareStore: new FirmwareStore(output),
		machine: new MachineControls(context.globalState, () => midi.cancelCapture()),
		sounds: new SoundMemory(context, output),
		diagnostics: vscode.languages.createDiagnosticCollection('strdltn'),
		status: new SongStatus(sessions),
		// In the engine page the audio thread is real-time already: the helper has nothing to do there.
		audioThread: createAudioThread(context, output, () => sessions.all, () => !!p.remoteEngine?.active),
	} as Parts;
	p.edits = new SongEdits(p);
	p.transport = new Transport(p);
	p.measureAudio = new MeasureAudio(p);
	p.host = createSessionHost(p);
	context.subscriptions.push(output, p.firmwareLibrary, midi, p.songs, p.diagnostics, p.audioThread);
	void showSideBarOnFirstOpen(context);
	return p;
}

function setupTutorialParts(p: Parts): void {
	const { tutorial, tour, answers } = setupTutorials({
		context: p.context,
		output: p.output,
		sessions: p.sessions.all,
		engineFor: (document) => p.transport.engineFor(document),
		frontEditor: () => p.sessions.frontEditor(),
		browser: p.browser,
		rack: p.rack,
		devices: p.devices,
		mixerPlace: p.mixerPlace,
		fadersSight: p.fadersSight,
	});
	p.tutorial = tutorial;
	p.tour = tour;
	p.tutorialAnswers = answers;
}

/** Last, when everything they use exists. */
function start(p: Parts): void {
	void Promise.all([p.snippets.refresh(), p.songs.refresh()]).then(() => p.browser.start()).then(() => p.rack.refresh());
	void p.sounds.recall(() => p.browser.allSounds().length > 0, (list) => p.browser.setSounds(list));
	p.welcome.maybeShowOnStartup();
	void removeOldDownloads(p.context.globalStorageUri.fsPath, p.output);
}

function apiDeps(p: Parts): ApiDeps {
	return {
		...p,
		sessions: p.sessions.all,
		status: p.status.item,
		clearFirmwareCache: (ask) => clearFirmwareCache(p, ask),
		frontEditor: () => p.sessions.frontEditor(),
		hotSwapAtCursor: () => hotSwapAtCursor(p),
		readSounds: () => p.sounds.read(),
		revealOffset: (document, offset) => p.edits.revealOffset(document, offset),
		workspaceUris,
		panelsShown: () => p.status.panelsShown,
		statusVisible: () => p.status.visible,
		remembering: () => p.sounds.remembering,
	};
}
