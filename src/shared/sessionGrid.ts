// The rows and cells of the Session grid (src/arrangement/grid.ts). As in Live's Session view a row is a scene: row i
// is section i of the song, and each part's cell in it is what that part plays in that section. A part in clip form
// (src/shared/partClips.ts) shows the key of its run there, so a clip that lasts several sections shows in each of
// their rows; its clips that no section plays get rows of their own below the scenes, one per key, still launchable.
import type { Lane } from './arrangement.ts';
import type { ArrangementSection } from './controls.ts';
import { firstClip } from './partClips.ts';
import type { LaunchMode } from './launchSettings.ts';
import type { ColumnState } from './sessionColumn.ts';

export type SessionCell =
	/** A section of a part that is not in clip form: filled when the part plays in it. */
	| { kind: 'section'; filled: boolean }
	/** A clip of a part in clip form. */
	| { kind: 'clip'; key: string }
	/** A section where a part made by code (src/shared/generatedClips.ts) plays: read-only. */
	| { kind: 'code' }
	| { kind: 'empty' };

/** A row of the grid: a scene (`section`, its index) or, without one, the clips of key `label` that no scene plays. */
export interface SessionRow {
	label: string;
	section?: number;
}

const EMPTY: SessionCell = { kind: 'empty' };

/** Whether a cell holds something to launch or to light: a clip, a code cell, or a section the part plays in. */
export function isFilled(cell: SessionCell | undefined): boolean {
	return cell?.kind === 'clip' || cell?.kind === 'code' || (cell?.kind === 'section' && cell.filled);
}

/** What a press on a cell does to its part: loops a section or a clip, stops it, or nothing for the reason given. */
export type CellPress = { section: number } | { clip: string } | 'stop' | 'code' | 'empty';

/**
 * A press on the cell in `row` of a part whose column is in `state` (sessionColumn.ts): the part loops that section or
 * clip. In launch mode Toggle a cell that plays, by hand or because its scene does, stops, and so does one that waits to
 * play; in the others it starts again. A section the part is silent in stops it. One that waits to stop plays on. `empty`: a part in clip form has no clip there.
 */
export function pressCell(cell: SessionCell | undefined, row: number, state?: ColumnState, mode: LaunchMode = 'toggle'): CellPress {
	if (cell?.kind === 'code') return 'code';
	if (cell?.kind !== 'clip' && cell?.kind !== 'section') return 'empty';
	const plays = mode === 'toggle' && (state?.queued === row || (state?.playing === row && state.queued === undefined));
	if (plays || !isFilled(cell)) return 'stop';
	return cell.kind === 'clip' ? { clip: cell.key } : { section: row };
}

/** The clip a part in clip form plays in `section`: the key of its run at the section's first bar. */
export function sceneKey(lane: Lane, section: ArrangementSection): string | undefined {
	return lane.clips.find((clip) => section.start >= clip.start && section.start < clip.start + clip.bars)?.key;
}

/** The keys of a part in clip form that no section plays, in the order of its object. */
export function unusedKeys(lane: Lane | undefined, sections: readonly ArrangementSection[]): string[] {
	if (lane?.form !== 'clips') return [];
	const used = new Set(sections.map((section) => sceneKey(lane, section)));
	return (lane.keys ?? []).filter((key) => !used.has(key));
}

/** The scenes, then one row per key that some part in clip form has and no section plays. */
export function sessionRows(sections: readonly ArrangementSection[], lanes: readonly Lane[]): SessionRow[] {
	const extra: string[] = [];
	for (const lane of lanes) for (const key of unusedKeys(lane, sections)) if (!extra.includes(key)) extra.push(key);
	return [...sections.map((section, index) => ({ label: section.label, section: index })), ...extra.map((label) => ({ label }))];
}

/** Whether a part plays anywhere in a section: a clip of its lane overlaps it. */
function overlaps(lane: Lane, section: ArrangementSection): boolean {
	return lane.clips.some((clip) => clip.start < section.start + section.cycles && clip.start + clip.bars > section.start);
}

export function cellOf(lane: Lane | undefined, sections: readonly ArrangementSection[], row: SessionRow): SessionCell {
	const section = row.section === undefined ? undefined : sections[row.section];
	if (lane?.form === 'clips') {
		const key = section ? sceneKey(lane, section) : unusedKeys(lane, sections).find((k) => k === row.label);
		return key === undefined ? EMPTY : { kind: 'clip', key };
	}
	if (!section || row.section === undefined) return EMPTY;
	// By its bars: before the engine has sampled the part, one clip lasts over all the scenes it plays in.
	const filled = !!lane && overlaps(lane, section);
	if (lane?.generated) return filled ? { kind: 'code' } : EMPTY;
	return { kind: 'section', filled };
}

/** The cells of one part's column, by row. */
export function columnCells(lane: Lane | undefined, sections: readonly ArrangementSection[], rows: readonly SessionRow[]): SessionCell[] {
	return rows.map((row) => cellOf(lane, sections, row));
}

/** The name of the clip in a cell: its key, or the one a part of one plain string gets with its first cut. None for the other cells. */
export function clipLabel(cell: SessionCell | undefined, lane: Lane | undefined, part = ''): string | undefined {
	if (cell?.kind === 'clip') return cell.key;
	return cell?.kind === 'section' && cell.filled && lane?.form === 'plain' ? firstClip(part) : undefined;
}

/** The row of clip `key` in a column: `prefer` when it holds that key (the cell that was clicked), else the first. */
export function keyRow(cells: readonly SessionCell[], key: string, prefer?: number): number {
	const holds = (cell: SessionCell | undefined) => cell?.kind === 'clip' && cell.key === key;
	return prefer !== undefined && holds(cells[prefer]) ? prefer : cells.findIndex(holds);
}
