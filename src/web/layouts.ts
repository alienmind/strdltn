// The layouts the browser keeps for the user: the one in use, and those saved under a name.
import { isFields } from '../shared/messageCheck';
import { type Dock, hideView, LAYOUTS, readDock } from './dock';

const KEY = 'strdltn.dock';

export interface KeptLayouts {
	now: Dock;
	own: Record<string, Dock>;
	keep(): void;
}

function read(): unknown {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? 'null');
	} catch {
		// Not written by this page: as if there were none.
		return undefined;
	}
}

/** A tablet held upright has no room for the Browser beside the song: it opens from the rail. A phone shows one view at a time
 * and keeps the full layout for a larger window. */
const first = (): Dock => (matchMedia('(min-width: 761px) and (max-width: 900px) and (min-height: 481px) and (pointer: coarse)').matches ? hideView(hideView(LAYOUTS.Default!, 'browser'), 'files') : LAYOUTS.Default!);

export function keptLayouts(): KeptLayouts {
	const saved = read();
	const fields = isFields(saved) ? saved : {};
	const own = Object.entries(isFields(fields.own) ? fields.own : {}).flatMap(([name, value]) => {
		const dock = readDock(value);
		return dock ? [[name, dock] as const] : [];
	});
	const kept: KeptLayouts = {
		now: readDock(fields.now) ?? first(),
		own: Object.fromEntries(own),
		keep: () => localStorage.setItem(KEY, JSON.stringify({ now: kept.now, own: kept.own })),
	};
	return kept;
}
