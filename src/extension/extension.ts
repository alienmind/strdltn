import { desktop } from '#desktop';
import { actions, type Disposable, home, notices, openLog, stores, views } from '#host';
import { createApi, type ApiDeps, type StrdltnApi } from './api';
import { setupArrangement } from './arrangementSetup';
import { registerBrowser, setupBrowser } from './browserSetup';
import { BuiltInContent } from './builtInContent';
import { ControlSurfaces } from './controlSurfaces';
import { clearFirmwareCache, registerCacheCommands } from './cacheCommands';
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
import { createMidi } from './midiNative';
import { registerMixer, setupMixer } from './mixerSetup';
import { PackCache } from './packs';
import type { Parts } from './parts';
import { setupRack } from './rackSetup';
import { createSessionHost } from './sessionHost';
import { setupEngine } from './engineSetup';
import { setupPlugins } from './plugins/setup';
import { SnippetLibrary } from './snippets';
import { registerSaving } from './songSave';
import { SampleDrops } from './sampleDrops';
import { SongEdits } from './songEdits';
import { SongSessions } from './songSessions';
import { SoundMemory } from './soundMemory';
import { SongStatus } from './statusBar';
import { Transport } from './transport';
import { setupTutorials } from './tutorialSetup';
import { VISUALS_VIEW, VisualsView } from './visuals';
import { watchFolders } from './watchers';
import { cacheFolders } from './workspace';
import { setupWelcome } from './welcomeSetup';
import { createAudioThread, setupThreads, threadReport } from './threadSetup';

export type { StrdltnApi };

export function activate(ends: Disposable[]): StrdltnApi {
	const p = createCore(ends);
	const subscribe = (disposables: Disposable[]) => ends.push(...disposables);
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
		views.fill(VISUALS_VIEW, (view) => p.visuals.fill(view), { keep: true }),
		...p.transport.commands(),
		...p.edits.commands(),
		registerSaving(p),
		...registerKnobCommands(p),
		...registerCacheCommands(p),
		...registerFirmwareCommands(p),
		actions.register('strdltn.showVersion', () => notices.tell(p.identity)),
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

/** The parts that need no other part, and the ones that only hold `p`. The setup steps of activate() add the rest. */
function createCore(ends: Disposable[]): Parts {
	const output = openLog('strdltn');
	const identity = identityOf();
	output.line(identity);
	const firmwareCache = new FirmwareCache(output);
	const midi = createMidi(output);
	const sessions = new SongSessions();
	// Partial until activate() returns: see parts.ts.
	const p = {
		ends,
		output,
		identity,
		sessions,
		packs: new PackCache(output),
		firmwareCache,
		firmwareLibrary: new FirmwareLibrary(firmwareCache),
		midi,
		snippets: new SnippetLibrary(),
		builtIn: new BuiltInContent(output),
		visuals: new VisualsView(output),
		songs: new SongList(),
		firmwareStore: new FirmwareStore(output),
		machine: new MachineControls(stores.user, () => midi.cancelCapture()),
		sounds: new SoundMemory(output),
		status: new SongStatus(sessions),
		// In the engine page the audio thread is real-time already: the helper has nothing to do there.
		audioThread: createAudioThread(output, () => sessions.all, () => !!p.remoteEngine?.active),
	} as Parts;
	p.edits = new SongEdits(p);
	p.sampleDrops = new SampleDrops(output, {
		refresh: async (song) => void (await Promise.all([...sessions.all].filter(({ document }) => document === song).map((session) => session.refreshSamples()))),
		evaluate: (song) => sessions.evaluateIfPlaying(song),
	});
	p.transport = new Transport(p);
	p.measureAudio = new MeasureAudio(p);
	p.host = createSessionHost(p);
	ends.push(output, p.firmwareLibrary, midi, p.songs, p.audioThread);
	void showSideBarOnFirstOpen();
	return p;
}

function setupTutorialParts(p: Parts): void {
	const { tutorial, tour, answers } = setupTutorials({
		ends: p.ends,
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
	void Promise.all([p.snippets.refresh(), p.songs.refresh(), p.builtIn.load()]).then(() => p.browser.start()).then(() => p.rack.refresh());
	void p.sounds.recall(() => p.browser.allSounds().length > 0, (list) => p.browser.setSounds(list));
	p.welcome.maybeShowOnStartup();
	void desktop?.removeOldDownloads(home.kept.disk, p.output);
}

function apiDeps(p: Parts): ApiDeps {
	return {
		...p,
		sessions: p.sessions.all,
		clearFirmwareCache: (ask) => clearFirmwareCache(p, ask),
		frontEditor: () => p.sessions.frontEditor(),
		hotSwapAtCursor: () => hotSwapAtCursor(p),
		readSounds: () => p.sounds.read(),
		revealOffset: (document, offset) => p.edits.revealOffset(document, offset),
		cacheFolders,
		panelsShown: () => p.status.panelsShown,
		shown: () => p.status.shown,
		remembering: () => p.sounds.remembering,
	};
}
