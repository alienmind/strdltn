// The layouts the browser keeps for the user: the one in use, and those saved under a name.
import { isFields } from '../shared/messageCheck';
import { type Dock, LAYOUTS, readDock } from './dock';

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

export function keptLayouts(): KeptLayouts {
	const saved = read();
	const fields = isFields(saved) ? saved : {};
	const own = Object.entries(isFields(fields.own) ? fields.own : {}).flatMap(([name, value]) => {
		const dock = readDock(value);
		return dock ? [[name, dock] as const] : [];
	});
	const kept: KeptLayouts = {
		now: readDock(fields.now) ?? LAYOUTS.Default!,
		own: Object.fromEntries(own),
		keep: () => localStorage.setItem(KEY, JSON.stringify({ now: kept.now, own: kept.own })),
	};
	return kept;
}
