// The tabs of the web editor for the model. It has no text editor: a song is always in the Strudel editor.
import type { Problems, Tab, Tabs, TextViews } from '../model/tabs';
import { disposable } from '../model/signal';
import { documents, type TextDocument } from './documents';
import { placeOf, uriOf } from './project';
import { type Tab as Shown, window } from './window';

const tabOf = (tab: Shown): Tab => ({
	title: tab.label,
	...(tab.uri ? { place: placeOf(tab.uri), editor: tab.panel ? ('song' as const) : ('text' as const) } : {}),
	unsaved: false,
	close: async () => window.close(tab),
});

export const tabs: Tabs = {
	get all() {
		return window.tabs.map(tabOf);
	},
	get front() {
		return window.active && tabOf(window.active);
	},
	show: async (place) => void (await window.open(uriOf(place))),
	swap: async (place) => void (await window.open(uriOf(place))),
	onChange: (listener) => window.tabGroups.onDidChangeTabs(() => listener()),
};

const never = () => disposable(() => undefined);

export const texts: TextViews = {
	front: undefined,
	shown: [],
	open: async (song, at) => {
		await window.open((song as TextDocument).uri);
		if (!documents.all.has((song as TextDocument).uri.path)) return;
		if (at !== undefined) void window.active?.panel?.webview.postMessage({ type: 'select', offset: at });
	},
	fold: async () => undefined,
	onFront: never,
	onSelect: never,
	extend: never,
};

/** The page of the song shows its error itself. */
export const problems: Problems = { show: () => undefined };
