// The ring: the frame around the cells of the Session that a control surface's pads hold now, as Live draws around the
// clips a surface controls. It moves by one or by a whole grid and stays on the song, so no pad is wasted past its end.
import type { SurfaceProfile } from './model.ts';

export interface Ring {
	/** The part of the first column of pads, and the row of the Session of the first row of pads. */
	column: number;
	row: number;
	columns: number;
	rows: number;
}

/** A ring as the Session draws it: whose it is, and its place among the surfaces, which picks its color. */
export interface RingView extends Ring {
	name: string;
	color: number;
}

export function newRing(profile: Pick<SurfaceProfile, 'columns' | 'rows'>): Ring {
	return { column: 0, row: 0, columns: profile.columns, rows: profile.rows };
}

const clamp = (value: number, size: number, total: number) => Math.min(Math.max(0, total - size), Math.max(0, value));

/** The ring kept on a song of `columns` parts and `rows` rows: its last pads are on the last part and the last row. */
export function clampRing(ring: Ring, song: { columns: number; rows: number }): Ring {
	const column = clamp(ring.column, ring.columns, song.columns);
	const row = clamp(ring.row, ring.rows, song.rows);
	return column === ring.column && row === ring.row ? ring : { ...ring, column, row };
}

/** The ring moved by `columns` and `rows`, times its own size with `whole`; the same object when it cannot move there. */
export function moveRing(ring: Ring, move: { columns: number; rows: number; whole?: boolean }, song: { columns: number; rows: number }): Ring {
	const [across, down] = move.whole ? [ring.columns, ring.rows] : [1, 1];
	const moved = clampRing({ ...ring, column: ring.column + move.columns * across, row: ring.row + move.rows * down }, song);
	return moved.column === ring.column && moved.row === ring.row ? ring : moved;
}
