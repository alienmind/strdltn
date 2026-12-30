// The firmware parts made and wired: the hub (FirmwareMarket), fm1-live (NativeFm1Host), the FM-1 flasher, the Synths
// Gallery tab and the screen popup, and their commands.
import { desktop } from '#desktop';
import { actions, type Disposable, notices, settings } from '#host';
import { SynthsGallery } from './gallery';
import { FirmwareMarket } from './market';
import { PluginMarket } from './plugins/market';
import type { Parts } from './parts';
import { FirmwareScreen } from './screen';

const flashEnabled = () => settings.get<boolean>('strdltn.experimental.fm1Flash', false);

export function setupFirmware(p: Parts): Disposable[] {
	const { output, browser, firmwareLibrary } = p;
	p.market = new FirmwareMarket(firmwareLibrary, browser, output);
	// The plugins' pictures are kept with the firmwares'.
	p.pluginMarket = new PluginMarket({ output, browser, library: p.pluginLibrary, previews: p.market.previews });
	if (desktop) {
		p.nativeFm1 = new desktop.NativeFm1Host(firmwareLibrary, p.market, output);
		p.fm1Flasher = new desktop.Fm1Flasher(firmwareLibrary, p.market, p.midi, output);
	}
	let nativeRunningIds: string[] = [];
	p.gallery = new SynthsGallery(output, {
		itemsFor: (page) => browser.itemsFor(page),
		user: () => browser.userIndex(),
		nativeRunning: () => nativeRunningIds,
		flashEnabled,
		wantFirmware: () => p.market.want(),
		playFor: (id, page) => browser.playFor(id, page),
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
	// The popup's Insert does what the Library row's does.
	p.screen = new FirmwareScreen(
		(id) => p.market.screenSource(id),
		output,
		(id) => void browser.handle({ type: 'insert', id: `firmware:${id}` }),
		(id) => p.market.install(id),
	);
	void firmwareLibrary.refresh();
	const showRunning = (ids: string[]) => {
		nativeRunningIds = ids;
		browser.setNativeRunning(ids);
		p.gallery.setNativeRunning(ids);
	};
	return [
		p.market,
		p.pluginMarket,
		p.gallery,
		browser.onDidChangeItems(() => p.gallery.refreshItems()),
		browser.onDidChangeUser((user) => p.gallery.setUser(user)),
		...(p.nativeFm1 ? [p.nativeFm1, p.nativeFm1.onDidChange(showRunning)] : []),
	];
}

export function registerFirmwareCommands(p: Parts): Disposable[] {
	return [
		actions.register('strdltn.runNativeFm1', (id?: string) => runNativeFm1(p, id)),
		actions.register('strdltn.stopNativeFm1', () => p.nativeFm1?.stopAll()),
		actions.register('strdltn.manageFirmwareRepos', () => p.market.manageRepos()),
		actions.register('strdltn.installAllFirmwares', () => p.market.installAll()),
		actions.register('strdltn.flashFm1Hardware', (id?: string) => flashFm1(p, typeof id === 'string' ? id : undefined)),
		actions.register('strdltn.openSynthsGallery', () => p.gallery.open('all')),
		settings.onChange((touches) => {
			if (touches('strdltn.experimental.fm1Flash')) {
				const on = flashEnabled();
				p.browser.setFlashEnabled(on);
				p.gallery.setFlashEnabled(on);
			}
		}),
	];
}

/** A web page starts no program and opens no USB port for a firmware. */
const needsDesktop = (what: string) => void notices.warn(`strdltn: ${what} works in VS Code on your computer only.`);

export const toggleNativeFm1 = async (p: Parts, id: string): Promise<unknown> => (p.nativeFm1 ? p.nativeFm1.toggle(id) : needsDesktop('the native FM-1 emulator'));
export const flashFm1 = async (p: Parts, id?: string): Promise<void> => (p.fm1Flasher ? p.fm1Flasher.flash(id) : needsDesktop('flashing an FM-1'));

/** The firmware named, else one picked from SHRUB and the installed `.fwsc` firmwares, started or stopped in fm1-live. */
async function runNativeFm1(p: Parts, id?: string): Promise<void> {
	if (typeof id === 'string' && id) {
		await toggleNativeFm1(p, id);
		return;
	}
	const picks = [
		{ label: 'SHRUB (native fm1-live JIT)', id: 'shrub', description: 'Run your SHRUB .fwsc natively at 240 MHz' },
		...p.firmwareLibrary
			.all()
			.filter((fw) => fw.runtime === 'fwsc')
			.map((fw) => ({ label: fw.name, id: fw.id, description: `Installed .fwsc (${fw.path})` })),
	];
	const chosen = await notices.pick(picks, { hint: 'Choose an FM-1 .fwsc firmware to run natively in fm1-live' });
	if (chosen) await toggleNativeFm1(p, chosen.id);
}
