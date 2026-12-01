// The view state the Arrangement page keeps for its next start: zoom, follow, snap and the folded automation lanes. It
// comes back from the page's saved state, which another version of the page may have written, so it is checked here.

export interface ArrangementSaved {
	/** Pixels per bar. Missing when the page never saved one: a new song then fits itself to the width. */
	zoom?: number;
	follow: boolean;
	snap: boolean;
	/** Automation lanes folded by hand, by name. */
	folded: string[];
	/** How automation shows: in lanes of its own under the parts, drawn over its part's row (as Live does), or not. */
	autoShow: AutoShow;
}

export type AutoShow = 'lanes' | 'parts' | 'off';
const AUTO_SHOWS: readonly string[] = ['lanes', 'parts', 'off'];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The saved view state in `value`, with the defaults for what is missing or of the wrong type. */
export function readArrangementSaved(value: unknown): ArrangementSaved {
	const saved = isRecord(value) ? value : {};
	const zoom = typeof saved.zoom === 'number' && Number.isFinite(saved.zoom) ? saved.zoom : undefined;
	const folded = Array.isArray(saved.folded) ? saved.folded.filter((name): name is string => typeof name === 'string') : [];
	return {
		...(zoom === undefined ? {} : { zoom }),
		follow: typeof saved.follow === 'boolean' ? saved.follow : true,
		snap: typeof saved.snap === 'boolean' ? saved.snap : true,
		folded,
		autoShow: typeof saved.autoShow === 'string' && AUTO_SHOWS.includes(saved.autoShow) ? (saved.autoShow as AutoShow) : 'lanes',
	};
}
