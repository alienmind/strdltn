// A row of the Sequence seen on another grid than its own, for a surface whose buttons set how long a step is: sixteenths
// can be looked at and edited as triplets or as thirty-seconds. Nothing is lost by looking: a press works on a grid that
// holds both, and the string is written in its shortest form as always.
import { lcm } from '../mini.ts';
import { MAX_LENGTH, normalRow, rowRate } from '../stepRows.ts';
import { type DrumRow, type Drums, setSteps } from '../steps.ts';
import { drumBase } from '../gmDrums.ts';

/** More steps than this in one row make a string nobody reads. */
const MAX_CELLS = 192;

const resampled = (hits: readonly number[], length: number): number[] => {
	const cells = new Array<number>(length).fill(0);
	hits.forEach((hit, i) => {
		const at = Math.floor((i * length) / hits.length + 1e-9);
		cells[at] = Math.max(cells[at] ?? 0, hit);
	});
	return cells;
};

/** The row's steps on a grid of `grid` steps a cycle. A row that does not last a whole number of them keeps its own. */
export function cellsOf(row: Pick<DrumRow, 'hits' | 'rate'>, steps: number, grid: number | undefined): { hits: number[]; rate: number } {
	const rate = rowRate(row, steps);
	const length = grid === undefined ? row.hits.length : (row.hits.length * grid) / rate;
	if (grid === undefined || grid === rate || !Number.isInteger(length)) return { hits: row.hits, rate };
	return { hits: resampled(row.hits, length), rate: grid };
}

const withoutRing = ({ euclid: _euclid, ...row }: DrumRow): DrumRow => row;

/** `change` on one cell of the row as `cellsOf` shows it. Undefined: there is no such cell. */
export function editCell(drums: Drums, row: number, cell: number, grid: number | undefined, change: (now: number) => number): Drums | undefined {
	const own = drums.rows[row];
	if (!own) return undefined;
	const shown = cellsOf(own, drums.steps, grid);
	const now = shown.hits[cell];
	if (now === undefined) return undefined;
	const rate = rowRate(own, drums.steps);
	const fine = lcm(rate, shown.rate);
	const length = (own.hits.length * fine) / rate;
	if (length > MAX_CELLS) return undefined;
	const hits = resampled(own.hits, length);
	const each = fine / shown.rate;
	hits.fill(0, cell * each, (cell + 1) * each);
	hits[cell * each] = change(now);
	const base = own.rate === undefined ? setSteps(drums, fine) : drums;
	const next = withoutRing({ ...own, hits, ...(own.rate === undefined ? {} : { rate: fine }) });
	return { ...base, rows: base.rows.map((other, i) => (i === row ? next : other)) };
}

/** The row `length` cells long, in cells of the grid it is shown on. */
export function lengthOnGrid(drums: Drums, row: number, length: number, grid: number | undefined): Drums | undefined {
	const own = drums.rows[row];
	if (!own || length < 1 || length > MAX_LENGTH) return undefined;
	const { hits, rate } = cellsOf(own, drums.steps, grid);
	const next = withoutRing({ ...own, hits: Array.from({ length }, (_, i) => hits[i] ?? 0), rate });
	return { ...drums, rows: drums.rows.map((other, i) => (i === row ? normalRow(next, drums.steps) : other)) };
}

/** Every row with a hit twice as long, its steps once more. Undefined: one would be too long. */
export function doubled(drums: Drums): Drums | undefined {
	const plays = ({ hits }: DrumRow) => hits.some((hit) => hit > 0);
	if (drums.rows.some((row) => plays(row) && row.hits.length * 2 > MAX_LENGTH)) return undefined;
	return { ...drums, rows: drums.rows.map((row) => (plays(row) ? { ...withoutRing(row), hits: [...row.hits, ...row.hits], rate: rowRate(row, drums.steps) } : row)) };
}

/** The steps of the row for sound `to` too, in place of those it has. */
export function copiedRow(drums: Drums, row: number, to: string): Drums | undefined {
	const from = drums.rows[row];
	if (!from || drumBase(from.sound) === drumBase(to)) return undefined;
	const { muted: _muted, ...copy } = from;
	return { ...drums, rows: [...drums.rows.filter(({ sound }) => drumBase(sound) !== drumBase(to)), { ...copy, sound: to, hits: [...from.hits] }] };
}
