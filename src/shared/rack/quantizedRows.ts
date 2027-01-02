// Quantize on the drums of a clip: every hit on the nearest step of a grid, and the pairs of steps swung. Hits that are on the
// grid already stay as they are written.
import { padInUse } from './drums.ts';
import { lcm } from '../mini.ts';
import { rowRate, setSwing } from '../stepRows.ts';
import { type DrumRow, type Drums, setSteps } from '../steps.ts';
import { velocityAt, withVelocity } from '../stepVelocity.ts';

/** `row` with its hits on whole steps of `grid`, both counted in the row's own steps of `rate` a cycle, a multiple of `grid`. */
function snapped(row: DrumRow, rate: number, grid: number): DrumRow {
	const { length } = row.hits;
	const each = rate / grid;
	const hits = new Array<number>(length).fill(0);
	const velocity = new Array<number>(length).fill(1);
	row.hits.forEach((hit, step) => {
		const at = (Math.round(step / each) * each) % length;
		if (hit > 0 && !hits[at]) [hits[at], velocity[at]] = [hit, velocityAt(row, step)];
	});
	const { euclid: _euclid, ...plain } = row;
	return withVelocity({ ...plain, hits }, velocity);
}

const isOn = (row: DrumRow, rate: number, grid: number): boolean => row.hits.every((hit, step) => hit <= 0 || Number.isInteger(Math.round(((step * grid) / rate) * 1e6) / 1e6));

/** `swing`: 0 leaves the rows as they swing now. `only`: the row of this sound. */
export function quantizedRows(drums: Drums, grid: number, { swing = 0, only }: { swing?: number; only?: string | undefined } = {}): Drums {
	const mine = (row: DrumRow) => only === undefined || padInUse([row.sound], only);
	const off = (row: DrumRow) => mine(row) && !isOn(row, rowRate(row, drums.steps), grid);
	const wide = drums.rows.some((row) => row.rate === undefined && off(row)) ? setSteps(drums, lcm(drums.steps, grid)) : drums;
	const rows = wide.rows.map((row) => {
		if (!off(row)) return row;
		const rate = rowRate(row, wide.steps);
		const fine = lcm(rate, grid);
		return fine === rate ? snapped(row, rate, grid) : snapped(finer(row, fine / rate, fine), fine, grid);
	});
	const even = { ...wide, rows };
	return swing > 0 ? even.rows.reduce((now, row, at) => (mine(row) && row.hits.some((hit) => hit > 0) ? setSwing(now, at, swing) : now), even) : even;
}

/** A row of its own rate in steps `times` as short. */
function finer(row: DrumRow, times: number, rate: number): DrumRow {
	const spread = (values: readonly number[], rest: number) => values.flatMap((value) => [value, ...new Array<number>(times - 1).fill(rest)]);
	return withVelocity({ ...row, hits: spread(row.hits, 0), rate }, row.velocity && spread(row.velocity, 1));
}
