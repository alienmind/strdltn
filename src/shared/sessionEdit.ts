// What the keys do to a cell of the Session grid (src/arrangement/grid.ts): Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D and Delete, as the
// gestures of clipEdit.ts. A cell stands for its part in one scene, so a clip that lasts over several scenes is taken
// out of this one only.
import type { Lane } from './arrangement.ts';
import type { ClipGesture } from './clipEdit.ts';
import type { ArrangementSection } from './controls.ts';
import { isFilled, type SessionCell } from './sessionGrid.ts';

export type CellEdit = 'cut' | 'copy' | 'paste' | 'delete';
/** Ctrl+D goes to the row below the selection, or repeats a scene: more than one cell's gestures. */
export type GridEdit = CellEdit | 'duplicate';

/** The edit a key asks for, or undefined. */
export function cellEditOf({ key, ctrlKey, metaKey, altKey }: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): GridEdit | undefined {
	if (altKey) return undefined;
	if (ctrlKey || metaKey) return ({ x: 'cut', c: 'copy', v: 'paste', d: 'duplicate' } as const)[key.toLowerCase() as 'x' | 'c' | 'v' | 'd'];
	return key === 'Delete' || key === 'Backspace' ? 'delete' : undefined;
}

/** The gestures of `edit` on a cell, in order: none on an empty cell, or why the part cannot be edited. */
export function cellGestures(edit: CellEdit, cell: SessionCell, lane: Lane | undefined, section: ArrangementSection | undefined): ClipGesture[] | { refused: string } {
	if (!lane?.form) return { refused: lane?.reason ?? 'its clips cannot be edited' };
	const span = section && { start: section.start, bars: section.cycles };
	if (edit === 'paste') return [{ op: 'paste', ...(span && { to: span.start, bars: span.bars }) }];
	if (!isFilled(cell)) return [];
	const key = cell.kind === 'clip' ? cell.key : undefined;
	const out: ClipGesture[] = [];
	if (edit !== 'delete') out.push({ op: 'copy', ...(span ?? { start: 0, bars: 1 }), ...(key === undefined ? {} : { key }) });
	if (edit === 'copy') return out;
	if (key !== undefined) out.push({ op: 'clear', key, ...span });
	else if (span) out.push({ op: 'delete', ...span });
	return out;
}
