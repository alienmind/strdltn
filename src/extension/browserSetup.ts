// The Browser made and wired: what its rows do (insert, preview, play, the firmware buttons), its view in the side bar,
// the MIDI ports it lists, and its commands.
import { actions, desk, type Disposable, notices, project, views } from '#host';
import { isMachineControl } from '../shared/controls';
import { BrowserView } from './browser';
import type { BrowserActions } from './browserActions';
import { hotSwapAtCursor } from './hotSwapSetup';
import { PackImport } from './packImport';
import type { Parts } from './parts';
import { onPreviewLevel } from './previewLevel';
import { flashFm1, toggleNativeFm1 } from './firmwareSetup';

export function setupBrowser(p: Parts): void {
	p.browser = new BrowserView({ snippets: p.snippets, songs: p.songs, builtIn: p.builtIn }, p.output, { ...songActions(p), ...firmwareActions(p), ...pluginActions(p) });
	p.packImport = new PackImport(p.output, {
		song: () => p.edits.insertTarget(),
		refresh: async () => void (await Promise.all([...p.sessions.all].map((session) => session.refreshSamples()))),
	});
}

/** The open songs take the firmwares as they are now. */
const refreshFirmware = (p: Parts) => Promise.all([...p.sessions.all].map((session) => session.refreshFirmware()));

/** What the Browser asks of the songs: preview, insert, the transport, the hot-swap. */
function songActions(p: Parts): Omit<BrowserActions, keyof ReturnType<typeof firmwareActions> | keyof ReturnType<typeof pluginActions>> {
	return {
		preview: (name, index) => p.edits.previewSound(name, index),
		playing: () => [...p.sessions.all].some((s) => s.started),
		control: (message) => (isMachineControl(message) ? p.machine.control(message) : p.mixer.control(message)),
		insert: (text, bare, argument, bank) => p.edits.insertText(text, bare, argument, bank),
		insertFirmware: (text, bare, url) => p.edits.insertFirmware(text, bare, url),
		insertHardware: (id) => p.edits.insertHardware(id),
		previewMidi: (portHint, durationMs) => p.midi.previewNote(portHint, durationMs),
		hotSwap: async (message) => {
			if (message.type === 'hotSwap') return void (await hotSwapAtCursor(p));
			if (message.type === 'hotSwapStep') return p.hotSwap.step(message.delta);
			if (message.type === 'hotSwapPick') return p.hotSwap.pick(message.id);
			return p.hotSwap.end(message.keep);
		},
		song: () => {
			const at = p.edits.insertTarget();
			return at && { name: at.name.replace(/\.strudel$/, ''), text: at.text };
		},
		stopSong: (uri) => {
			for (const session of p.sessions.all) if (session.document.key === uri.key && session.started) session.stop();
		},
		openTutorial: async (id) => void (await (id === 'tour' ? p.tour.start() : p.tutorial.open(id))),
	};
}

/** What the Browser's firmware rows ask of the hub, fm1-live, the flasher and the gallery. */
function firmwareActions(p: Parts) {
	return {
		showScreen: (id: string) => void p.screen.show(id),
		openEditor: (id: string) => p.market.openEditor(id),
		runNative: async (id: string) => {
			await toggleNativeFm1(p, id);
		},
		manageRepos: () => p.market.manageRepos(),
		flashHardware: (id: string) => flashFm1(p, id),
		install: async (id: string) => {
			await p.market.install(id);
			await refreshFirmware(p);
		},
		installAll: async (ids: string[]) => {
			await p.market.installAll(ids);
			await refreshFirmware(p);
		},
		uninstallFirmware: async (id: string) => {
			if (await p.firmwareLibrary.uninstall(id)) await refreshFirmware(p);
		},
		copyFirmwareToProject: async (id: string) => {
			const folder = await p.firmwareLibrary.copyToProject(id);
			void notices.tell(folder ? `strdltn: copied to ${project.label(folder)}.` : 'strdltn: open a folder first: the copy goes into its firmware/ folder.');
		},
		firmwareFile: async (id: string) => (await p.market.screenSource(id))?.file,
		emuWasmFile: () => p.market.emuWasmFile().catch(() => undefined),
		wantFirmware: () => {
			p.market.want();
			void p.pluginMarket.want();
		},
		openGallery: (tab?: Parameters<NonNullable<BrowserActions['openGallery']>>[0]) => p.gallery.open(tab),
	} satisfies Partial<BrowserActions>;
}

/** What the Browser's plugin rows ask. */
function pluginActions(p: Parts) {
	return {
		installPlugin: (id: string) => p.pluginCommands.install(() => p.pluginMarket.install(id)),
		usePlugin: async (id: string) => {
			const plugin = p.pluginLibrary.find(id);
			if (plugin) await p.pluginCommands.use(plugin);
		},
		uninstallPlugin: (id: string) => p.pluginLibrary.remove(id),
		addPlugin: () => p.pluginCommands.add(),
	} satisfies Partial<BrowserActions>;
}

/** The Browser's view, the MIDI ports it lists, and its commands. */
export function registerBrowser(p: Parts): Disposable[] {
	const browser = p.browser;
	// The MIDI category of the Browser: the ports of this machine, kept current by the worker (it reads them every 2 s).
	// Only where the extension host runs on the user's machine: in a Codespace it would list the cloud machine's.
	const ports = p.midi.onPorts((list) => browser.setMidiPorts(list));
	if (!desk.about.remote) void p.midi.listPorts();
	return [
		ports,
		onPreviewLevel((level) => browser.setPreviewLevel(level)),
		// The Browser keeps its page while hidden, so its filters and open headings survive a
		// switch to another side bar.
		views.fill('strdltn.browser', (view) => {
			p.packImport.serve(view);
			browser.fill(view);
		}, { keep: true }),
		actions.register('strdltn.focusSearch', () => browser.focusSearch()),
		actions.register('strdltn.importPack', () => p.packImport.open()),
		actions.register('strdltn.refreshBrowser', () =>
			Promise.all([browser.refresh(), ...[...p.sessions.all].flatMap((s) => [s.refreshSamples(), s.refreshFirmware()])]),
		),
		project.onFolders(() => browser.refresh()),
		actions.register('strdltn.newTrack', (arg?: { group?: string; rename?: boolean }) => browser.newTrack(typeof arg?.group === 'string' ? arg.group : undefined, arg?.rename !== false)),
	];
}
