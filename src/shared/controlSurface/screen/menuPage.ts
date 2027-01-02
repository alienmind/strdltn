// The menu of the + and the Swap button on the screen of a Push: the path on top, the entries in sight over the buttons that
// pick them, and the marked one in full between them.
import type { AddChoice } from '../addTree.ts';
import { IN_SIGHT, type SurfaceMenu } from '../menu.ts';
import { CLOSE, LOAD, type OpenMenu, PREVIEW } from '../menuHand.ts';
import type { ScreenName, ScreenView } from './view.ts';

const ACCENT = '#ff7a1a';
const PLAIN = '#8a93a6';

export function menuPage({ menu, which, previews }: { menu: SurfaceMenu<AddChoice>; which: OpenMenu; previews: boolean }): ScreenView {
	const { entries, at, first, marked } = menu;
	const names: (ScreenName | undefined)[] = Array.from({ length: IN_SIGHT });
	names[CLOSE] = { text: 'Close', color: PLAIN };
	if (which !== 'name') names[PREVIEW] = { text: 'Preview', color: ACCENT, ...(previews ? { on: true } : {}) };
	names[LOAD] = { text: marked?.entries ? 'Open' : which === 'name' ? 'Set' : 'Load', color: PLAIN };
	return {
		kind: 'page',
		names,
		title: menu.path.join(' > '),
		lower: Array.from({ length: IN_SIGHT }, (_, i): ScreenName | undefined => {
			const entry = entries[first + i];
			return entry && { text: entry.label, color: entry.color ?? ACCENT, ...(first + i === at ? { on: true } : {}) };
		}),
		cells: [],
		...(marked ? { big: { title: marked.label, line: [marked.detail === marked.label ? '' : marked.detail, entries.length > 1 ? `${at + 1} of ${entries.length}` : ''].filter(Boolean).join('   ') } } : {}),
		more: { left: first > 0, right: first + IN_SIGHT < entries.length },
	};
}
