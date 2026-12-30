// The firmware parts made and wired: the hub (FirmwareMarket), fm1-live (NativeFm1Host), the FM-1 flasher, the Synths
// Gallery tab and the screen popup, and their commands.
import { actions, type Disposable, notices, settings } from '#host';
import { Fm1Flasher } from './fm1Flasher';
import { SynthsGallery } from './gallery';
import { FirmwareMarket } from './market';
import { NativeFm1Host } from './nativeFm1';
import { PluginMarket } from './plugins/market';
import type { Parts } from './parts';
import { FirmwareScreen } from './screen';

const flashEnabled = () => settings.get<boolean>('strdltn.experimental.fm1Flash', false);

export function setupFirmware(p: Parts): Disposable[] {
	const { context, output, browser, firmwareLibrary } = p;
	p.market = new FirmwareMarket(context, firmwareLibrary, browser, output);
	// The plugins' pictures are kept with the firmwares'.
	p.pluginMarket = new PluginMarket({ context, output, browser, library: p.pluginLibrary, previews: p.market.previews });
	p.nativeFm1 = new NativeFm1Host(context, firmwareLibrary, p.market, output);
	p.fm1Flasher = new Fm1Flasher(context.asAbsolutePath('dist'), firmwareLibrary, p.market, p.midi, output);
	let nativeRunningIds: string[] = [];
	p.gallery = new SynthsGallery(context, output, {
		itemsFor: (webview) => browser.itemsFor(webview),
		user: () => browser.userIndex(),
		nativeRunning: () => nativeRunningIds,
		flashEnabled,
		wantFirmware: () => p.market.want(),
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
	// The popup's Insert does what the Library row's does.
	p.screen = new FirmwareScreen(
		context,
		(id) => p.market.screenSource(id),
		output,
		(id) => void browser.handle({ type: 'insert', id: `firmware:${id}` }),
		(id) => p.market.install(id),
	);
	void firmwareLibrary.refresh();
	return [
		p.market,
		p.pluginMarket,
		p.gallery,
		browser.onDidChangeItems(() => p.gallery.refreshItems()),
		browser.onDidChangeUser((user) => p.gallery.setUser(user)),
		p.nativeFm1,
		p.nativeFm1.onDidChange((ids) => {
			nativeRunningIds = ids;
			browser.setNativeRunning(ids);
			p.gallery.setNativeRunning(ids);
		}),
	];
}

export function registerFirmwareCommands(p: Parts): Disposable[] {
	return [
		actions.register('strdltn.runNativeFm1', (id?: string) => runNativeFm1(p, id)),
		actions.register('strdltn.stopNativeFm1', () => p.nativeFm1.stopAll()),
		actions.register('strdltn.manageFirmwareRepos', () => p.market.manageRepos()),
		actions.register('strdltn.installAllFirmwares', () => p.market.installAll()),
		actions.register('strdltn.flashFm1Hardware', (id?: string) => p.fm1Flasher.flash(typeof id === 'string' ? id : undefined)),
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

/** The firmware named, else one picked from SHRUB and the installed `.fwsc` firmwares, started or stopped in fm1-live. */
async function runNativeFm1(p: Parts, id?: string): Promise<void> {
	if (typeof id === 'string' && id) {
		await p.nativeFm1.toggle(id);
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
	if (chosen) await p.nativeFm1.toggle(chosen.id);
}
