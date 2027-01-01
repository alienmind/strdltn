// Several cells of the Session at once: the rectangle that Shift with the arrow keys or a click selects, and what the keys
// do to it. Each cell is edited by the gestures one cell alone gets (sessionEdit.ts); the host writes them as one edit.
import type { ClipGesture } from './clipEdit.ts';

export interface CellPlace {
	row: number;
	column: number;
}

export const sameCell = (one: CellPlace, other: CellPlace): boolean => one.row === other.row && one.column === other.column;

/** The selected cells, both ends included. */
export interface CellBlock {
	top: number;
	bottom: number;
	left: number;
	right: number;
}

/** A gesture on part `chain`. `slot`: which copied clip a copy keeps and a paste puts in. */
export interface BlockGesture {
	chain: number;
	part?: string | undefined;
	gesture: ClipGesture;
	slot?: string;
}

/** The rectangle between two cells. A scene stands for all the parts, so a block that touches the scenes' column holds every one. */
export function blockOf(from: CellPlace, to: CellPlace, columns: number): CellBlock {
	const scenes = from.column >= columns || to.column >= columns;
	return {
		top: Math.min(from.row, to.row),
		bottom: Math.max(from.row, to.row),
		left: scenes ? 0 : Math.min(from.column, to.column),
		right: scenes ? columns : Math.max(from.column, to.column),
	};
}

export const inBlock = (block: CellBlock, { row, column }: CellPlace): boolean => row >= block.top && row <= block.bottom && column >= block.left && column <= block.right;

/** The cells of a block, the scenes' column left out. */
export function blockCells(block: CellBlock, columns: number): CellPlace[] {
	const cells: CellPlace[] = [];
	for (let row = block.top; row <= block.bottom; row++) for (let column = block.left; column <= Math.min(block.right, columns - 1); column++) cells.push({ row, column });
	return cells;
}

/** The name of a copied cell: its place in the block. */
export const slotOf = (block: CellBlock, { row, column }: CellPlace): string => `${row - block.top}:${column - block.left}`;
