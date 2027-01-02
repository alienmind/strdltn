// The "..." of the Browser's place row: what is about the whole Browser or the place it is in, and used now and then.
import type { FromBrowser } from '../shared/browser.ts';
import { parentOf } from '../shared/catalog.ts';
import { isNarrowed } from '../shared/places.ts';
import type { MenuEntry } from '../ui/menu.ts';
import type { App } from './app.ts';
import { openFm1Help } from './fm1Help.ts';

/** The whole library is hundreds of megabytes: a place or a search first. */
const MOST_KEPT = 200;

export function pageMenu({ model, post, importPack }: App, saveSearch: () => void): MenuEntry[] {
	const { filter, preview, found } = model;
	const add = (label: string, message: FromBrowser): MenuEntry => ({ label, run: () => post(message) });
	const inPlugins = filter.category === 'plugins' || parentOf(filter.category) === 'plugins';
	const missing = found.items.filter((item) => item.kind === 'firmware' && item.available && !item.externalUrl);
	const shown = found.items.filter(({ urls }) => urls?.length);
	const keep: MenuEntry[] = model.keeps
		? [
				add('Keep the sounds of the song offline', { type: 'keepOffline', label: 'the song' }),
				{
					label: `Keep these ${shown.length} sounds offline`,
					disabled: !shown.length || shown.length > MOST_KEPT,
					run: () => post({ type: 'keepOffline', ids: shown.map(({ id }) => id), label: `${shown.length} sounds` }),
				},
				'separator',
			]
		: [];
	return [
		...keep,
		{ label: 'Listen on click', checked: preview, run: () => post({ type: 'setPreview', on: !preview }) },
		{ label: 'Save this search...', disabled: !isNarrowed(filter), run: saveSearch },
		add('Hot-swap the sound under the cursor (Ctrl+Alt+H)', { type: 'hotSwap' }),
		'separator',
		{ label: 'Import a sample pack...', run: importPack },
		add('New track', { type: 'newTrack', group: filter.category === 'songs' ? filter.group : undefined }),
		add('Synths gallery', { type: 'openGallery', tab: inPlugins ? 'fm1' : 'synths' }),
		add('User manual (PDF)', { type: 'openManual' }),
		'separator',
		...(inPlugins && missing.length ? [add(`Download all of these firmwares (${missing.length})...`, { type: 'installAll', ids: missing.map((item) => item.id) })] : []),
		add('Add a WebCLAP plugin...', { type: 'addPlugin' }),
		add('Firmware repositories...', { type: 'manageRepos' }),
		{ label: 'About FM-1 synths', run: () => openFm1Help(() => post({ type: 'manageRepos' })) },
	];
}
