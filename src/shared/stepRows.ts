// How one row of the step sequencer plays, as Live's per-lane Steps, Rate, Dir and Swing. All of it is plain Strudel:
//
// - Length and rate stay in the part's string as a polymeter: `{bd ~ bd ~ ~}%16` loops its 5 steps at 16 steps a
//   cycle, so rows of different lengths drift against each other. A row of the grid's length at the grid's rate is a
//   plain row again.
// - Reverse turns the row's hits around in place: nothing is written but the new steps.
// - Backward (`.rev()`), ping-pong (`.palindrome()`), random (`.shuffle(n)`), swing (`.swingBy(by, every)`) and a muted
//   row (`.hush()`) are calls, and a call cannot reach one row inside a string. Such a row is written as its own string with its calls, and the part's
//   sound becomes `stack("bd*4, ~ sd", "hh*8".swingBy(0.2, 8))` (steps.ts).
//
// See "Clip editors" in doc/ARCHITECTURE.md.
import type { DrumRow, Drums } from './steps.ts';
import { euclid } from './euclid.ts';
import { must } from './must.ts';
import { hasVelocity, readVelocity, velocityText, type VelocityRead, withVelocity } from './stepVelocity.ts';
import { type MiniNode, mod } from './mini.ts';

/** The rates a row offers: steps a cycle. */
export const RATES = [8, 16, 32];
/**
 * The swing amounts the knob goes through: how late the second step of each pair is, as a part of a step (upstream's
 * `swingBy(x, n)` measures `x` in half slices, and a slice is a pair). 0.333 is a triplet shuffle, as upstream's `swing`.
 */
export const SWINGS = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.333, 0.4, 0.5];
/** The longest row a drag makes. */
export const MAX_LENGTH = 64;

export type RowDir = NonNullable<DrumRow['dir']>;

/** The directions a row offers, with the sign its button shows. */
export const ROW_DIRS: readonly { dir?: RowDir; glyph: string; name: string }[] = [
	{ glyph: '\u2192', name: 'Forward' },
	{ dir: 'backward', glyph: '\u2190', name: 'Backward' },
	{ dir: 'pingpong', glyph: '\u21c4', name: 'Alternate' },
	{ dir: 'random', glyph: '?', name: 'Random' },
];

export const rowDir = (row: Pick<DrumRow, 'dir'>): (typeof ROW_DIRS)[number] => must(ROW_DIRS.find((d) => d.dir === row.dir), 'the direction of the row');

/** The steps a cycle row `row` plays: its own rate, or the grid's. */
export function rowRate(row: Pick<DrumRow, 'rate'>, steps: number): number {
	return row.rate ?? steps;
}

/** The row plays its own way, so it is written as its own string with its calls. */
export function playsOwnWay(row: DrumRow): boolean {
	return !!row.dir || !!row.swing || !!row.muted || hasVelocity(row);
}

/** One step as a word of the string: the sound with its chance (`bd`, `bd?`, `bd?0.25`), or a rest. */
export function stepWord(sound: string, hit: number): string {
	if (hit <= 0) return '~';
	if (hit >= 1 - 1e-9) return sound;
	const drop = Math.round((1 - hit) * 100) / 100;
	return drop === 0.5 ? `${sound}?` : `${sound}?${drop}`;
}

/** A row with its own length or rate as a polymeter: `{bd ~ bd ~ ~}%16`. Undefined when it has no hit. */
export function polyText(row: DrumRow, steps: number): string | undefined {
	if (!row.hits.some((h) => h > 0)) return undefined;
	return `{${row.hits.map((h) => stepWord(row.sound, h)).join(' ')}}%${rowRate(row, steps)}`;
}

/** The row needs `{ }%rate`: its length or its rate is not the grid's. */
export function ownMeter(row: DrumRow, steps: number): boolean {
	return row.rate !== undefined && !(row.rate === steps && row.hits.length === steps);
}

/** A row of the grid's length at the grid's rate is a plain row: the rate goes. */
export function normalRow(row: DrumRow, steps: number): DrumRow {
	if (row.rate === undefined || ownMeter(row, steps)) return row;
	const { rate: _rate, ...plain } = row;
	return plain;
}

/** The row's own meter and way of playing, short: `5/16`, a ping-pong arrow, `?` for random, `sw`. Empty for a plain row. */
export function rowBadge(row: DrumRow, steps: number): string {
	const parts: string[] = [];
	if (ownMeter(row, steps)) parts.push(`${row.hits.length}/${rowRate(row, steps)}`);
	if (row.dir) parts.push(rowDir(row).glyph);
	if (row.swing) parts.push('sw');
	return parts.join(' ');
}

/** The calls after a row's own string. */
export function callsText(row: DrumRow, steps: number): string {
	// First: what comes after it moves the hits with their velocities.
	let out = velocityText(row, steps, ownMeter(row, steps));
	if (row.dir === 'backward') out += '.rev()';
	if (row.dir === 'pingpong') out += '.palindrome()';
	if (row.dir === 'random') out += `.shuffle(${rowRate(row, steps)})`;
	if (row.swing) out += `.swingBy(${Math.round(row.swing.by * 1000) / 1000}, ${row.swing.every})`;
	if (row.muted) out += '.hush()';
	return out;
}

/** What calls after a string say about its rows. `shuffle`: the slices asked for. */
interface RowCalls {
	velocity?: VelocityRead;
	dir?: RowDir;
	shuffle?: number;
	swing?: { by: number; every: number };
	muted?: true;
}

/** What the calls after a string say about its rows, or why they are not read. */
export function readCalls(calls: readonly { name: string; args: string[] }[]): RowCalls | { error: string } {
	const out: RowCalls = {};
	for (const call of calls) {
		const args = call.args.map(Number);
		// NaN when the argument is not there: then every test below fails, as for a written NaN.
		const [first = NaN, second = NaN] = args;
		const velocity = call.name === 'velocity' && call.args.length === 1 && !out.velocity && !out.dir && !out.swing ? readVelocity(call.args[0] ?? '') : undefined;
		if (velocity) out.velocity = velocity;
		else if (call.name === 'palindrome' && !args.length && !out.dir) out.dir = 'pingpong';
		// `.swingBy(x, n).rev()` turns the swing around too, which a row cannot say.
		else if (call.name === 'rev' && !args.length && !out.dir && !out.swing) out.dir = 'backward';
		else if (call.name === 'hush' && !args.length) out.muted = true;
		else if (call.name === 'shuffle' && args.length === 1 && Number.isInteger(first) && first > 0 && !out.dir) {
			out.dir = 'random';
			out.shuffle = first;
		} else if (call.name === 'swingBy' && args.length === 2 && args.every(Number.isFinite) && Number.isInteger(second) && second > 0 && !out.swing) out.swing = { by: first, every: second };
		else return { error: `.${call.name}(${call.args.join(', ')}) after a string of the drums is not read: the grid reads .velocity(...) right after the string, .rev(), .palindrome(), .shuffle(n), .swingBy(x, n) and .hush()` };
	}
	return out;
}

/** The rows of `{bd ~ sd?}%16`: one per sound and lane, each step the sound, its chance, or a rest. */
export function polyRows(node: Extract<MiniNode, { t: 'poly' }>): DrumRow[] | { error: string } {
	const rows: DrumRow[] = [];
	for (const lane of node.lanes) {
		const steps: { sound?: string; chance: number }[] = [];
		for (const item of lane) {
			const inner = item.t === 'chance' ? item.node : item;
			if (inner.t === 'rest') steps.push({ chance: 0 });
			else if (inner.t === 'atom') steps.push({ sound: inner.value, chance: item.t === 'chance' ? 1 - item.drop : 1 });
			else return { error: 'a step of { } holds more than one sound: the grid holds one hit a step' };
		}
		for (const sound of new Set(steps.flatMap((s) => (s.sound ? [s.sound] : [])))) {
			rows.push({ sound, hits: steps.map((s) => (s.sound === sound ? s.chance : 0)), rate: node.per });
		}
	}
	return rows;
}

// ---- edits of a row, shared by the step sequencer, the Rack's Sequence and the tests --------------------------------

function withRow(drums: Drums, row: number, change: (r: DrumRow) => DrumRow): Drums {
	return { ...drums, rows: drums.rows.map((r, i) => (i === row ? normalRow(change(r), drums.steps) : r)) };
}

/** Without its ring: a row whose steps were changed by hand is no Euclid rhythm any more. */
function plain(row: DrumRow): DrumRow {
	const { euclid: _euclid, ...rest } = row;
	return rest;
}

/** A drag to step `length` - 1: the row loops there. Steps past its old end come in empty. */
export function setLength(drums: Drums, row: number, length: number): Drums {
	const n = Math.max(1, Math.min(MAX_LENGTH, Math.round(length)));
	return withRow(drums, row, (r) => withVelocity({ ...plain(r), hits: Array.from({ length: n }, (_, i) => r.hits[i] ?? 0), rate: rowRate(r, drums.steps) }, r.velocity));
}

/** Steps a cycle for the row: it plays faster or slower than the grid. */
export function setRate(drums: Drums, row: number, rate: number): Drums {
	if (!Number.isInteger(rate) || rate < 1 || rate > MAX_LENGTH) return drums;
	return withRow(drums, row, (r) => ({ ...plain(r), rate }));
}

/** The row's steps the other way round, in place. */
export function reverseRow(drums: Drums, row: number): Drums {
	return withRow(drums, row, (r) => withVelocity({ ...plain(r), hits: [...r.hits].reverse() }, r.velocity && [...r.velocity].reverse()));
}

/** Forward (undefined), backward, ping-pong or random. */
export function setDir(drums: Drums, row: number, dir: RowDir | undefined): Drums {
	return withRow(drums, row, (r) => {
		const { dir: _dir, ...rest } = r;
		return dir ? { ...rest, dir } : rest;
	});
}

/** Row `row` silent, its steps kept, or heard again. */
export function setMuted(drums: Drums, row: number, muted: boolean): Drums {
	return withRow(drums, row, (r) => {
		const { muted: _muted, ...rest } = r;
		return muted ? { ...rest, muted } : rest;
	});
}

/** The rows with a hit beside row `row`: a row with none is not in the string, so it has nothing to mute. */
const othersOf = (drums: Drums, row: number): DrumRow[] => drums.rows.filter((r, i) => i !== row && r.hits.some((h) => h > 0));

/** Strudel has no solo inside a string: a row is soloed when all the others are muted and it is not. */
export function isRowSoloed(drums: Drums, row: number): boolean {
	const others = othersOf(drums, row);
	return !drums.rows[row]?.muted && others.length > 0 && others.every((r) => r.muted);
}

/** Row `row` alone, or every row again when it already is. */
export function toggleRowSolo(drums: Drums, row: number): Drums {
	const on = !isRowSoloed(drums, row);
	return drums.rows.reduce((next, _, i) => setMuted(next, i, on && i !== row), drums);
}

/** Swing `by` (0: none, at most 0.9 of a step) on the row's pairs of steps. */
export function setSwing(drums: Drums, row: number, by: number): Drums {
	return withRow(drums, row, (r) => {
		const { swing: _swing, ...rest } = r;
		if (!(by > 0)) return rest;
		return { ...rest, swing: { by: Math.min(0.9, by), every: Math.max(1, Math.floor(rowRate(r, drums.steps) / 2)) } };
	});
}

/** The length on the row's button: `16`, and `5/32` for a row at a rate of its own. */
export function lengthLabel(row: Pick<DrumRow, 'hits' | 'rate'>, steps: number): string {
	const rate = rowRate(row, steps);
	return rate === steps ? String(row.hits.length) : `${row.hits.length}/${rate}`;
}

/** Steps a note may start before its place and still count as in it: a third of a cycle is not a whole binary number. */
const EARLY = 0.01;

/**
 * The step that row `row` plays at `cycle`; none for a random one. `.rev()` turns each cycle around, not the row's loop, so
 * a backward row of 5 steps goes back from the last step the cycle would have reached.
 */
export function playedStep(row: Pick<DrumRow, 'hits' | 'rate' | 'dir'>, steps: number, cycle: number): number | undefined {
	const length = row.hits.length;
	if (!length || row.dir === 'random') return undefined;
	const rate = row.rate ?? steps;
	const at = Math.floor(cycle * rate + EARLY);
	const bar = Math.floor(at / rate);
	const back = row.dir === 'backward' || (row.dir === 'pingpong' && mod(bar, 2) === 1);
	return mod(back ? 2 * bar * rate + rate - 1 - at : at, length);
}

/** The Euclid ring on a row with its own length: `k` hits over `n` steps stretched to its length, written as steps. */
export function euclidOnOwnRow(row: DrumRow, k: number, n: number, r: number): DrumRow {
	const every = row.hits.length / n;
	const pattern = euclid(k, n, r);
	return withVelocity({ ...plain(row), hits: row.hits.map((_, i) => (i % every === 0 && pattern[i / every] ? 1 : 0)) }, undefined);
}
