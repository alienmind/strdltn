// The step sequencer's model of a drum part and the mini-notation it writes back. One row per sound of the string
// (`bd`, `sd`, `hh:2`), one cell per step of one cycle, a cell is off (0) or on with its chance (1, or less for `?`).
// Rows are written as a stack in one string, each in its shortest plain form: `bd*4`, `~ sd ~ sd`, `[~ hh]*4`, or
// `bd(3,8,2)` for a row set by the Euclid ring. A string that was one sequence of different sounds (`bd sd hh`) stays
// one sequence while no two sounds share a step. See "Clip editors" in doc/ARCHITECTURE.md.
import type { ClipSource, TextEdit } from './clip.ts';
import { euclid, findEuclid } from './euclid.ts';
import { events, gcd, lcm, type MiniNode, parseMini, period } from './mini.ts';

export interface DrumRow {
	/** The word of the string: `bd`, `bd:3`. */
	sound: string;
	/** One per step: 0 off, else the chance it plays (1 without `?`). */
	hits: number[];
	/** Set by the Euclid ring, or read from `bd(k,n,r)`: written as such while the row still matches it. */
	euclid?: { k: number; n: number; r: number };
}

export interface Drums {
	steps: number;
	rows: DrumRow[];
	/** The string was one sequence (no top-level `,`): written so again while no two rows share a step. */
	merged: boolean;
}

/** Step counts the toolbar offers. */
export const STEP_COUNTS = [8, 12, 16, 32];
/** The chances a right-click goes through. */
export const CHANCES = [1, 0.75, 0.5, 0.25];

/** The drums of the string, or why the step sequencer cannot write them. */
export function readDrums(source: ClipSource): Drums | { error: string } {
	if (!source.literal) return { error: source.reason ?? 'no string' };
	const node = parseMini(source.literal.text);
	if ('error' in node) return { error: `the string is not read: ${node.error}` };
	if (period(node, 8) > 1) return { error: 'the drums change from cycle to cycle (< >): the step grid holds one cycle' };
	const text = source.literal.text;
	const grid = drumsOnGrid(events(node, 0), (sound) => firstIndex(text, sound));
	if ('error' in grid) return grid;
	const { steps, rows } = grid;
	// A row written as `bd(3,8,2)` keeps its ring.
	const items: MiniNode[] = node.t === 'stack' ? node.items : [node];
	for (const item of items) {
		if (item.t !== 'euclid' || item.node.t !== 'atom' || steps % item.n) continue;
		const row = rows.find((r) => r.sound === (item.node as { value: string }).value);
		if (row && matchesEuclid(row.hits, item.k, item.n, item.r)) row.euclid = { k: item.k, n: item.n, r: item.r };
	}
	return { steps, rows, merged: node.t !== 'stack' };
}

/**
 * Hits of one cycle (start 0 to 1, the sound, the chance) on the smallest step grid of 16, 12, 32, 24, 48 or 64 that
 * holds them all. Rows in the order `order` gives. Also used for what the engine plays of a part that is read-only.
 */
export function drumsOnGrid(list: { begin: number; value: string; chance: number }[], order: (sound: string) => number = () => 0): { steps: number; rows: DrumRow[] } | { error: string } {
	let slots = 1;
	for (const event of list) {
		const den = denominator(event.begin);
		if (den === undefined) return { error: 'a hit falls between the steps of a 64-step grid' };
		slots = lcm(slots, den);
	}
	const steps = [16, 12, 32, 24, 48, 64].find((s) => s % slots === 0);
	if (!steps) return { error: 'the hits do not fall on a grid of 64 steps or fewer' };
	const seen = [...new Set(list.map((e) => e.value))];
	const sounds = seen.map((sound, i) => ({ sound, at: order(sound), i })).sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.sound);
	const rows: DrumRow[] = sounds.map((sound) => ({ sound, hits: new Array(steps).fill(0) }));
	for (const event of list) {
		const row = rows.find((r) => r.sound === event.value)!;
		const at = Math.round(event.begin * steps) % steps;
		row.hits[at] = Math.max(row.hits[at], event.chance);
	}
	return { steps, rows };
}

function firstIndex(text: string, word: string): number {
	const match = new RegExp(`(^|[^A-Za-z0-9_#:])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_#:])`).exec(text);
	return match ? match.index : text.length;
}

function denominator(x: number): number | undefined {
	for (let den = 1; den <= 64; den++) if (Math.abs(x * den - Math.round(x * den)) < 1e-6) return den;
	return undefined;
}

function matchesEuclid(hits: number[], k: number, n: number, r: number): boolean {
	if (hits.length % n) return false;
	const every = hits.length / n;
	const pattern = euclid(k, n, r);
	return hits.every((h, i) => (i % every ? h === 0 : (h === 1) === pattern[i / every] && (h === 0 || h === 1)));
}

function chanceSuffix(chance: number): string {
	if (chance >= 1 - 1e-9) return '';
	const drop = Math.round((1 - chance) * 100) / 100;
	return drop === 0.5 ? '?' : `?${drop}`;
}

/** The shortest plain form of one line of tokens (`~` for a rest) over a cycle. */
function compact(tokens: string[]): string | undefined {
	const n = tokens.length;
	const used = tokens.map((t, i) => (t === '~' ? -1 : i)).filter((i) => i >= 0);
	if (!used.length) return undefined;
	const reduce = (list: string[]) => {
		const g = list.reduce((acc, t, i) => (t === '~' ? acc : gcd(acc, i)), list.length);
		return list.filter((_, i) => i % g === 0);
	};
	const plain = reduce(tokens);
	// The shortest repeating period.
	let p = n;
	for (let candidate = 1; candidate < n; candidate++) {
		if (n % candidate) continue;
		if (tokens.every((t, i) => t === tokens[i % candidate])) {
			p = candidate;
			break;
		}
	}
	const reps = n / p;
	if (reps > 1) {
		const unit = reduce(tokens.slice(0, p));
		if (unit.length === 1) return `${unit[0]}*${reps}`;
		if (plain.length > 4) return `[${unit.join(' ')}]*${reps}`;
	}
	return plain.join(' ');
}

/** One row as text: its Euclid form when the ring set it (or the row is long and is one exactly), else `compact`. */
function rowText(row: DrumRow, steps: number): string | undefined {
	const tokens = row.hits.map((h) => (h > 0 ? `${row.sound}${chanceSuffix(h)}` : '~'));
	const plain = compact(tokens);
	if (!plain) return undefined;
	const certain = row.hits.every((h) => h === 0 || h === 1);
	if (certain && row.euclid && matchesEuclid(row.hits, row.euclid.k, row.euclid.n, row.euclid.r)) return euclidText(row.sound, row.euclid);
	if (certain && !plain.includes('*') && plain.split(' ').length > 8) {
		const found = findEuclid(row.hits.map((h) => h > 0));
		if (found && found.k >= 3 && steps % found.n === 0) return euclidText(row.sound, found);
	}
	return plain;
}

function euclidText(sound: string, e: { k: number; n: number; r: number }): string {
	return `${sound}(${e.k},${e.n}${e.r ? `,${e.r}` : ''})`;
}

/** The string for the drums. */
export function writeDrums(drums: Drums): string {
	const { steps, rows } = drums;
	const shared = Array.from({ length: steps }, (_, i) => rows.filter((r) => r.hits[i] > 0).length).some((count) => count > 1);
	if (drums.merged && !shared && !rows.some((r) => r.euclid)) {
		const tokens = Array.from({ length: steps }, (_, i) => {
			const row = rows.find((r) => r.hits[i] > 0);
			return row ? `${row.sound}${chanceSuffix(row.hits[i])}` : '~';
		});
		return compact(tokens) ?? '~';
	}
	const lines = rows.map((row) => rowText(row, steps)).filter((t): t is string => !!t);
	return lines.length ? lines.join(', ') : '~';
}

/** The edit that writes `drums` into the part's string, or the reason it cannot be written. */
export function drumEdits(code: string, source: ClipSource, drums: Drums): { edits: TextEdit[] } | { refused: string } {
	if (!source.literal) return { refused: source.reason ?? 'the sounds are not a string' };
	if (code.slice(source.literal.from, source.literal.to) !== source.literal.text) return { refused: 'the code changed' };
	// The grid holds one cycle: a string that became `< >` while the grid was open would be written over by it.
	const now = readDrums(source);
	if ('error' in now) return { refused: now.error };
	return { edits: [{ from: source.literal.from, to: source.literal.to, insert: writeDrums(drums) }] };
}

// ---- edits of the model, shared by the page and the tests -----------------------------------------------------------

/** A click on a cell: on at full chance, or off. A hand edit leaves the ring. */
export function toggleStep(drums: Drums, row: number, step: number): Drums {
	return withRow(drums, row, (r) => {
		const hits = [...r.hits];
		hits[step] = hits[step] > 0 ? 0 : 1;
		return { sound: r.sound, hits };
	});
}

/** A right-click on an on cell: its chance goes 1 -> 0.75 -> 0.5 -> 0.25 -> 1. An off cell comes on at 0.5. */
export function cycleChance(drums: Drums, row: number, step: number): Drums {
	return withRow(drums, row, (r) => {
		const hits = [...r.hits];
		const now = hits[step];
		const index = CHANCES.findIndex((c) => Math.abs(c - now) < 1e-6);
		hits[step] = now === 0 ? 0.5 : CHANCES[(index + 1) % CHANCES.length];
		return { sound: r.sound, hits };
	});
}

/** The Euclid ring: the row becomes `k` hits over `n` steps turned `r`, stretched to the grid. `n` must divide the steps. */
export function setEuclid(drums: Drums, row: number, k: number, n: number, r: number): Drums {
	if (n < 1 || drums.steps % n) return drums;
	k = Math.max(0, Math.min(n, k));
	r = ((r % n) + n) % n;
	const every = drums.steps / n;
	const pattern = euclid(k, n, r);
	return withRow(drums, row, (old) => ({
		sound: old.sound,
		hits: Array.from({ length: drums.steps }, (_, i) => (i % every === 0 && pattern[i / every] ? 1 : 0)),
		euclid: { k, n, r },
	}));
}

/** Another step count: hits that fall on the new grid stay, the others go. A ring that does not fit is dropped. */
export function setSteps(drums: Drums, steps: number): Drums {
	return {
		...drums,
		steps,
		rows: drums.rows.map((row) => {
			const hits = new Array(steps).fill(0);
			row.hits.forEach((h, i) => {
				const at = (i * steps) / row.hits.length;
				if (h > 0 && Number.isInteger(at)) hits[at] = h;
			});
			return { sound: row.sound, hits, ...(row.euclid && steps % row.euclid.n === 0 ? { euclid: row.euclid } : {}) };
		}),
	};
}

/** The step counts the ring's `n` can take on a grid of `steps`: its divisors from 2. */
export function ringSizes(steps: number): number[] {
	const out: number[] = [];
	for (let n = 2; n <= steps; n++) if (steps % n === 0) out.push(n);
	return out;
}

/** What the ring shows for a row: its own `(k, n, r)`, or one found in its hits, or its hits over the whole grid. */
export function ringOf(drums: Drums, row: number): { k: number; n: number; r: number; euclid: boolean } {
	const r = drums.rows[row];
	if (!r) return { k: 0, n: drums.steps, r: 0, euclid: false };
	if (r.euclid) return { ...r.euclid, euclid: true };
	const found = findEuclid(r.hits.map((h) => h > 0));
	if (found) return { ...found, euclid: false };
	return { k: r.hits.filter((h) => h > 0).length, n: drums.steps, r: 0, euclid: false };
}

function withRow(drums: Drums, row: number, change: (r: DrumRow) => DrumRow): Drums {
	return { ...drums, rows: drums.rows.map((r, i) => (i === row ? change(r) : r)) };
}
