// What can be done with an item of the Browser: its main action, which Add, Enter and the row's button do, and its menu.
import type { FromBrowser } from '../shared/browser.ts';
import { isBuiltIn } from '../shared/builtIn.ts';
import { type CatalogItem, opens } from '../shared/catalog.ts';
import type { MenuEntry } from '../ui/menu.ts';
import { type App, type ItemRow, variationOf } from './app.ts';

export interface Action {
	icon: string;
	label: string;
	title: string;
	message(index?: number): FromBrowser;
}

export function mainAction(item: CatalogItem): Action {
	const { id } = item;
	if (item.available)
		return item.externalUrl
			? { icon: 'open', label: 'Get', title: `Get it from ${item.repo ?? item.externalUrl}`, message: () => ({ type: 'install', id }) }
			: { icon: 'install', label: 'Install', title: item.kind === 'plugin' ? 'Install it on this computer' : 'Install it into the firmware folder of the project', message: () => ({ type: 'install', id }) };
	if (item.kind === 'plugin') return { icon: 'open', label: 'Open', title: 'Put it on the master of this song and open its window', message: () => ({ type: 'insert', id }) };
	if (opens(item)) {
		const plays = item.kind === 'render' || item.kind === 'tutorial';
		return { icon: plays ? 'play' : 'open', label: plays ? 'Play' : 'Open', title: plays ? 'Play it' : 'Open it', message: () => ({ type: 'open', id }) };
	}
	return { icon: 'insert', label: 'Add', title: 'Add it to the song', message: (index) => ({ type: 'insert', id, index }) };
}

/** Songs and snippets are files: they rename, delete and reveal as in the Explorer. */
export const renamable = (item: CatalogItem): boolean => (item.kind === 'song' || item.kind === 'snippet') && item.place !== 'builtin';

/** The runtimes with a display of their own to show: VIBE .wasm. */
const hasScreen = (item: CatalogItem): boolean => item.kind === 'firmware' && item.runtime !== 'hardware' && item.runtime !== 'fwsc';
const runsNative = (item: CatalogItem): boolean => item.kind === 'firmware' && (item.id === 'firmware:shrub' || item.id === 'firmware:shrub-midi' || (item.runtime === 'fwsc' && !item.externalUrl));

/** What a firmware or a plugin can do besides its main action: also buttons of the details. */
export function deviceEntries({ model, post }: App, item: CatalogItem): { label: string; run: () => void }[] {
	const { id } = item;
	const entries: { label: string; run: () => void }[] = [];
	const add = (label: string, message: FromBrowser) => entries.push({ label, run: () => post(message) });
	if (hasScreen(item)) add('Show the screen', { type: 'screen', id });
	if (runsNative(item)) add(model.nativeRunning.has(id.slice('firmware:'.length)) ? 'Stop native fm1-live' : 'Run natively (fm1-live)', { type: 'runNative', id });
	if (model.flashEnabled && item.kind === 'firmware' && (item.runtime === 'fwsc' || item.runtime === 'hardware')) add('Flash to FM-1 hardware (experimental, at your own risk)...', { type: 'flashHardware', id });
	if (item.kind === 'firmware' && item.editorUrl) add('Open the synth editor', { type: 'openEditor', id });
	if (item.kind === 'firmware' && item.installed) add('Copy into this project', { type: 'copyToProject', id });
	if ((item.kind === 'firmware' && item.installed) || (item.kind === 'plugin' && !item.available)) add('Uninstall', { type: 'uninstall', id });
	return entries;
}

const copyLabel = (item: CatalogItem): string => (opens(item) && item.path ? 'Copy the relative path' : item.kind === 'snippet' ? 'Copy the code' : 'Copy the name');

export function itemMenu(app: App, row: ItemRow, extra: { colors: HTMLElement; editTags(): void }): MenuEntry[] {
	const { model, post, sound, list } = app;
	const { item } = row;
	const { id, code } = item;
	const index = variationOf(row);
	const main = mainAction(item);
	const entries: MenuEntry[] = [{ node: extra.colors }, 'separator'];
	const add = (label: string, message: FromBrowser) => entries.push({ label, run: () => post(message) });
	if (item.sound && !item.externalUrl) entries.push({ label: 'Play', run: () => sound.play(row) });
	add(main.label === 'Add' ? 'Add to the song' : main.label, main.message(index));
	if (item.kind === 'song') add('Add its code at the cursor', { type: 'insertSong', id });
	if (item.kind === 'function' && code) add('Add an example', { type: 'insertText', text: code });
	// A snippet that comes with strdltn has no file.
	if (item.kind === 'snippet') add(isBuiltIn(id) ? 'Open a copy' : 'Open the file', { type: 'open', id });
	if (item.kind === 'sound') add('Hot-swap the sound under the cursor (Ctrl+Alt+H)', { type: 'hotSwap' });
	entries.push(...deviceEntries(app, item));
	if (renamable(item)) {
		entries.push('separator', { label: 'Rename... (F2)', run: () => list.startRename(id) });
		add(model.downloads ? 'Show in Files' : 'Reveal in Explorer', { type: 'reveal', id, os: false });
		add(model.downloads ? 'Download' : 'Reveal in File Explorer', { type: 'reveal', id, os: true });
		add('Copy path', { type: 'copyPath', id });
		add('Delete...', { type: 'delete', id });
	}
	entries.push('separator');
	add(copyLabel(item), { type: 'copy', id, index });
	entries.push({ label: 'Edit tags...', run: extra.editTags });
	return entries;
}
