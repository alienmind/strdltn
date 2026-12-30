// The tabs of the web editor for the model. It has no text editor: a song is always in the Strudel editor.
import { disposable } from '../model/signal';
import type { Problems, Tab, Tabs, TextViews } from '../model/tabs';
import { documents } from './documents';
import { type OpenTab, window } from './window';

const tabOf = (tab: OpenTab): Tab => ({
	title: tab.title,
	...(tab.place ? { place: tab.place, editor: tab.sort.kind === 'song' ? ('song' as const) : ('text' as const) } : {}),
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
	show: (place) => window.open(place),
	swap: (place) => window.open(place),
	onChange: window.onChange,
};

const never = () => disposable(() => undefined);

export const texts: TextViews = {
	front: undefined,
	shown: [],
	open: async ({ place }, at) => {
		await window.open(place);
		if (at !== undefined && documents.at(place)) void window.active?.shown?.page.post({ type: 'select', offset: at });
	},
	fold: async () => undefined,
	onFront: never,
	onSelect: never,
	extend: never,
};

/** The page of the song shows its error itself. */
export const problems: Problems = { show: () => undefined };
