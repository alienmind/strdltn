// The cells of the Session grid (src/arrangement/grid.ts) and what plays in them. A part's column has one cell per
// section of the song; a part in clip form (src/shared/partClips.ts) has one cell per clip instead, as a column of
// Live's Session view holds its clips, and a part made by code one read-only cell. The song's position says which cell plays; a launch from the grid overrides it.
import { type Lane, playsIn, songPosition } from './arrangement.ts';
import type { ClipLaunchView } from './clipLaunch.ts';
import type { ArrangementSection } from './controls.ts';

export type SessionCell =
	/** A section of a part that is not in clip form: filled when the part plays in it. */
	| { kind: 'section'; filled: boolean }
	/** A clip of a part in clip form. */
	| { kind: 'clip'; key: string }
	/** The one cell of a part made by code (src/shared/generatedClips.ts): read-only, it plays where the part plays. */
	| { kind: 'code' }
	| { kind: 'empty' };

/** The rows of the grid: one per section, more when a part has more clips than the song has sections. */
export function gridRows(sections: readonly ArrangementSection[], lanes: readonly Lane[]): number {
	return Math.max(sections.length, ...lanes.map((lane) => (lane.form === 'clips' ? (lane.keys?.length ?? 0) : 0)));
}

export function cellOf(lane: Lane | undefined, sections: readonly ArrangementSection[], row: number): SessionCell {
	if (lane?.generated) return row === 0 ? { kind: 'code' } : { kind: 'empty' };
	if (lane?.form === 'clips') {
		const key = lane.keys?.[row];
		return key === undefined ? { kind: 'empty' } : { kind: 'clip', key };
	}
	return row < sections.length ? { kind: 'section', filled: playsIn(lane, row) } : { kind: 'empty' };
}

/** What a column plays now and what waits, by row: -1 none; `queued` -2 when the part stops at the next bar. */
export interface ColumnState {
	playing: number;
	queued?: number;
	launched: boolean;
}

/** The clip of a lane under bar `bar` of the song. */
function clipUnder(lane: Lane, bar: number | undefined): Lane['clips'][number] | undefined {
	return bar === undefined ? undefined : lane.clips.find((clip) => bar >= clip.start && bar < clip.start + clip.bars);
}

/** The clip of a part in clip form at bar `bar` of the song (its run there), by its key. */
function keyAt(lane: Lane, bar: number | undefined): string | undefined {
	return clipUnder(lane, bar)?.key;
}

/**
 * The state of the column of a part in clip form: the clip of the run that plays, or the one launched by hand from its
 * bar on. `queuedSection`: a scene that waits, whose first bar says which clip will play.
 */
export function clipColumnState(lane: Lane, sections: readonly ArrangementSection[], own: ClipLaunchView | undefined, position: number | undefined, queuedSection?: number): ColumnState {
	const row = (key: string | undefined) => (key === undefined ? -1 : (lane.keys ?? []).indexOf(key));
	const songRow = row(keyAt(lane, position === undefined ? undefined : songPosition(position, sections as ArrangementSection[])));
	if (!own) {
		const queuedStart = queuedSection === undefined ? undefined : sections[queuedSection]?.start;
		return { playing: songRow, ...(queuedStart === undefined ? {} : { queued: row(keyAt(lane, queuedStart)) }), launched: false };
	}
	const ownRow = row(own.clip);
	if (position !== undefined && position >= own.at) return { playing: ownRow, launched: true };
	return { playing: songRow, queued: own.clip === undefined ? -2 : ownRow, launched: true };
}

/**
 * How far into its run the clip `key` that plays is, 0 to 1. Launched by hand it loops its first run of the song, or one
 * bar at a time when it has none (the clip plays from code of its own then, and its length is not known here).
 */
export function clipProgress(lane: Lane, key: string, own: ClipLaunchView | undefined, position: number, sections: readonly ArrangementSection[]): number {
	if (own && position >= own.at) {
		const length = lane.clips.find((clip) => clip.key === key)?.bars ?? 1;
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

/** The column of a part made by code: its one cell plays while the song is inside one of its clips. */
export function codeColumnState(lane: Lane, sections: readonly ArrangementSection[], position: number | undefined): ColumnState {
	const at = position === undefined ? undefined : songPosition(position, sections as ArrangementSection[]);
	return { playing: clipUnder(lane, at) ? 0 : -1, launched: false };
}
