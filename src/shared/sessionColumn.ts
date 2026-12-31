// What plays in a column of the Session grid (src/arrangement/grid.ts), by row of src/shared/sessionGrid.ts. The song's
// position says which scene plays, and so which cell of each column; a launch from the grid overrides it for its part.
import { type Lane, songPosition } from './arrangement.ts';
import { type ClipLaunchView, launchSpan } from './clipLaunch.ts';
import type { ArrangementSection } from './controls.ts';
import { isFilled, keyRow, type SessionCell } from './sessionGrid.ts';

/** What a column plays now and what waits, by row: -1 none; `queued` -2 when the part stops at the next bar. */
export interface ColumnState {
	playing: number;
	queued?: number;
	launched: boolean;
}

/** The time of one column: the scene that plays (-1 none), the scene that waits, and the part's own launch. */
export interface ColumnTime {
	scene: number;
	position: number | undefined;
	queuedScene?: number;
	own?: ClipLaunchView;
	/** The row clicked for the launch, which wins when its clip shows in several rows. */
	ownRow?: number;
}

/**
 * The state of a column: the cell of the scene that plays, or the part's own launch from its bar on. A launch of a clip
 * lights the row of that clip, a launch of a section that section's row, a launch of neither stops the part.
 */
export function columnState(cells: readonly SessionCell[], time: ColumnTime): ColumnState {
	const lit = (row: number | undefined) => (row !== undefined && isFilled(cells[row]) ? row : -1);
	const { own, position } = time;
	if (!own) return { playing: lit(time.scene), ...(time.queuedScene === undefined ? {} : { queued: lit(time.queuedScene) }), launched: false };
	const stops = own.clip === undefined && own.section === undefined;
	const ownRow = own.clip !== undefined ? keyRow(cells, own.clip, time.ownRow) : (own.section ?? -1);
	if (position !== undefined && position >= own.at) return { playing: stops ? -1 : ownRow, launched: true };
	return { playing: lit(time.scene), queued: stops ? -2 : ownRow, launched: true };
}

/**
 * The columns that play a cell of row `row` and go on with it: what the scene's button stops. One that already waits for
 * another cell or for its stop is not among them, so the button answers a click at once.
 */
export function columnsOn(states: readonly ColumnState[], row: number): number[] {
	return states.flatMap((state, column) => (state.playing === row && state.queued === undefined ? [column] : []));
}

/** The clip of a lane under bar `bar` of the song. */
function clipUnder(lane: Lane, bar: number): Lane['clips'][number] | undefined {
	return lane.clips.find((clip) => bar >= clip.start && bar < clip.start + clip.bars);
}

/**
 * How far into its run the clip `key` that plays is, 0 to 1. Launched by hand from scene `scene` it loops its run there
 * (`launchSpan`), or one bar at a time when it has none (the clip plays from code of its own then, and its length is not
 * known here).
 */
export function clipProgress(lane: Lane, key: string, own: ClipLaunchView | undefined, position: number, sections: readonly ArrangementSection[], scene?: ArrangementSection): number {
	if (own && position >= own.at) {
		const runs = lane.clips.map(({ start, bars, key: run }) => ({ start, bars, ...(run === undefined ? {} : { key: run }) }));
		const length = launchSpan(runs, key, scene)?.length ?? 1;
		return ((position - own.at) % length) / length;
	}
	return runProgress(lane, position, sections);
}

/** How far into the clip of the lane under the song's position the song is, 0 to 1; 0 between clips. */
export function runProgress(lane: Lane, position: number, sections: readonly ArrangementSection[]): number {
	const at = songPosition(position, sections as ArrangementSection[]);
	const run = clipUnder(lane, at);
	return run ? Math.min(1, Math.max(0, (at - run.start) / run.bars)) : 0;
}
