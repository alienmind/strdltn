// A row of the Sequence seen on another grid than its own, for a surface whose buttons set how long a step is: sixteenths
// can be looked at and edited as triplets or as thirty-seconds. Nothing is lost by looking: a press works on a grid that
// holds both, and the string is written in its shortest form as always.
import { lcm } from '../mini.ts';
import { MAX_LENGTH, normalRow, rowRate } from '../stepRows.ts';
import { type DrumRow, type Drums, setSteps } from '../steps.ts';
import { velocityAt, withVelocity, writtenVelocity } from '../stepVelocity.ts';
import type { RowRhythm } from './drums.ts';
import { drumBase } from '../gmDrums.ts';

/** More steps than this in one row make a string nobody reads. */
const MAX_CELLS = 192;
const SIXTEENTHS = 16;

/** The steps of a row, seen on some grid. */
export interface Cells {
	hits: number[];
	/** As in DrumRow: missing while every hit is at full velocity. */
	velocity?: number[];
}

/** What a step is or becomes: its chance, 0 for none, and how hard it is played. */
export interface Cell {
	hit: number;
	velocity: number;
}

function resampled(row: Cells, length: number): Cells {
	const hits = new Array<number>(length).fill(0);
	const velocity = new Array<number>(length).fill(1);
	row.hits.forEach((hit, i) => {
		const at = Math.floor((i * length) / row.hits.length + 1e-9);
		// Of two hits in one cell the first says how hard.
		if (hit > 0 && !hits[at]) velocity[at] = velocityAt(row, i);
		hits[at] = Math.max(hits[at] ?? 0, hit);
	});
	return withVelocity({ hits }, velocity);
}

/** The row's steps on a grid of `grid` steps a cycle. A row that does not last a whole number of them keeps its own. */
export function cellsOf(row: Pick<DrumRow, 'hits' | 'rate' | 'velocity'>, steps: number, grid: number | undefined): Cells & { rate: number } {
	const rate = rowRate(row, steps);
	const length = grid === undefined ? row.hits.length : (row.hits.length * grid) / rate;
	if (grid === undefined || grid === rate || !Number.isInteger(length)) return { hits: row.hits, ...(row.velocity ? { velocity: row.velocity } : {}), rate };
	return { ...resampled(row, length), rate: grid };
}

const withoutRing = ({ euclid: _euclid, ...row }: DrumRow): DrumRow => row;

/** `change` on one cell of the row as `cellsOf` shows it. Undefined: there is no such cell. */
export function editCell(drums: Drums, row: number, cell: number, grid: number | undefined, change: (now: Cell) => Cell): Drums | undefined {
	const own = drums.rows[row];
	if (!own) return undefined;
	const shown = cellsOf(own, drums.steps, grid);
	const now = shown.hits[cell];
	if (now === undefined) return undefined;
	const rate = rowRate(own, drums.steps);
	const fine = lcm(rate, shown.rate);
	const length = (own.hits.length * fine) / rate;
	if (length > MAX_CELLS) return undefined;
	const cells = resampled(own, length);
	const { hits } = cells;
	const velocity = cells.velocity ?? new Array<number>(length).fill(1);
	const each = fine / shown.rate;
	hits.fill(0, cell * each, (cell + 1) * each);
	const next = change({ hit: now, velocity: velocityAt(shown, cell) });
	hits[cell * each] = next.hit;
	velocity[cell * each] = writtenVelocity(next.velocity);
	const base = own.rate === undefined ? setSteps(drums, fine) : drums;
	const edited = withVelocity(withoutRing({ ...own, hits, ...(own.rate === undefined ? {} : { rate: fine }) }), velocity);
	return { ...base, rows: base.rows.map((other, i) => (i === row ? edited : other)) };
}

/** The row `length` cells long, in cells of the grid it is shown on. */
export function lengthOnGrid(drums: Drums, row: number, length: number, grid: number | undefined): Drums | undefined {
	const own = drums.rows[row];
	if (!own || length < 1 || length > MAX_LENGTH) return undefined;
	const { hits, rate, velocity } = cellsOf(own, drums.steps, grid);
	const next = withVelocity(withoutRing({ ...own, hits: Array.from({ length }, (_, i) => hits[i] ?? 0), rate }), velocity);
	return { ...drums, rows: drums.rows.map((other, i) => (i === row ? normalRow(next, drums.steps) : other)) };
}

/** The row with the steps of a rhythm in place of its own, all at full velocity. */
export function withRhythm(drums: Drums, row: number, { hits, ring }: RowRhythm): Drums | undefined {
	if (!hits.length || hits.length > MAX_LENGTH) return undefined;
	const made = ({ velocity: _velocity, ...own }: DrumRow): DrumRow => ({ ...withoutRing(own), hits, rate: SIXTEENTHS, ...(ring ? { euclid: ring } : {}) });
	return { ...drums, rows: drums.rows.map((own, i) => (i === row ? normalRow(made(own), drums.steps) : own)) };
}

/** Every row with a hit twice as long, its steps once more. Undefined: one would be too long. */
export function doubled(drums: Drums): Drums | undefined {
	const plays = ({ hits }: DrumRow) => hits.some((hit) => hit > 0);
	if (drums.rows.some((row) => plays(row) && row.hits.length * 2 > MAX_LENGTH)) return undefined;
	return { ...drums, rows: drums.rows.map((row) => (plays(row) ? withVelocity({ ...withoutRing(row), hits: [...row.hits, ...row.hits], rate: rowRate(row, drums.steps) }, row.velocity && [...row.velocity, ...row.velocity]) : row)) };
}

/** The steps of the row for sound `to` too, in place of those it has. */
export function copiedRow(drums: Drums, row: number, to: string): Drums | undefined {
	const from = drums.rows[row];
	if (!from || drumBase(from.sound) === drumBase(to)) return undefined;
	const { muted: _muted, ...copy } = from;
	return { ...drums, rows: [...drums.rows.filter(({ sound }) => drumBase(sound) !== drumBase(to)), { ...copy, sound: to, hits: [...from.hits] }] };
}
