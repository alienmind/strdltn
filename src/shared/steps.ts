// The step sequencer's model of a drum part and the mini-notation it writes back. One row per sound of the string
// (`bd`, `sd`, `hh:2`), one cell per step of one cycle, a cell is off (0) or on with its chance (1, or less for `?`).
// Rows are written as a stack in one string, each in its shortest plain form: `bd*4`, `~ sd ~ sd`, `[~ hh]*4`, or
// `bd(3,8,2)` for a row set by the Euclid ring. A string that was one sequence of different sounds (`bd sd hh`) stays
// one sequence while no two sounds share a step. A row with its own length or rate is a polymeter in the string, and a
// row that plays its own way (a direction, swing, muted) is its own string in a `stack(...)` (stepRows.ts). See "Clip
// editors" in doc/ARCHITECTURE.md.
import type { ClipSource, TextEdit } from './clip.ts';
import { euclid, findEuclid } from './euclid.ts';
import { compareDrums } from './gmDrums.ts';
import { events, gcd, lcm, type MiniEvent, type MiniNode, parseMini, period } from './mini.ts';
import { must } from './must.ts';
import { callsText, euclidOnOwnRow, normalRow, ownMeter, playsOwnWay, polyRows, polyText, readCalls, rowRate, stepWord } from './stepRows.ts';

export interface DrumRow {
	/** The word of the string: `bd`, `bd:3`. */
	sound: string;
	/** One per step of the row: 0 off, else the chance it plays (1 without `?`). As many as the grid's steps, unless `rate`. */
	hits: number[];
	/** Set by the Euclid ring, or read from `bd(k,n,r)`: written as such while the row still matches it. */
	euclid?: { k: number; n: number; r: number };
	/** A row with its own length (`hits.length`), played at `rate` steps a cycle: `{bd ~ bd ~ ~}%16`. */
	rate?: number;
	/** Backward (`.rev()`), back and forth (`.palindrome()`) or shuffled (`.shuffle(n)`), written after the row's own string. */
	dir?: 'backward' | 'pingpong' | 'random';
	/** Silent, its steps kept: `.hush()` after the row's own string. */
	muted?: boolean;
	/** `.swingBy(by, every)` after the row's own string. */
	swing?: { by: number; every: number };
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

/** A string of the part's sound and the calls after it. */
interface Piece {
	text: string;
	calls: { name: string; args: string[] }[];
}

/** One string read: what plays on the grid, its rows with their own meter, and its top-level items. */
interface ReadPiece {
	events: MiniEvent[];
	poly: DrumRow[];
	items: MiniNode[];
	merged: boolean;
}

/** The drums of the string (or strings), or why the step sequencer cannot write them. */
export function readDrums(source: ClipSource): Drums | { error: string } {
	const pieces = piecesOf(source);
	if ('error' in pieces) return pieces;
	const read: ReadPiece[] = [];
	for (const piece of pieces) {
		const one = readPiece(piece.text);
		if ('error' in one) return one;
		read.push(one);
	}
	// A reversed string plays a hit from where it ends, so there the ends have to fall on the grid.
	const steps = gridSteps(read.flatMap((r, p) => (isReversed(pieces[p]) ? r.events.map((e) => ({ begin: e.end })) : r.events)));
	if (typeof steps !== 'number') return steps;
	const rows: DrumRow[] = [];
	for (const [p, piece] of pieces.entries()) {
		const own = pieceRows(piece, must(read[p], 'the read piece'), steps);
		if ('error' in own) return own;
		rows.push(...own);
	}
	const main = pieces.findIndex((p) => !p.calls.length);
	return { steps, rows, merged: main >= 0 && must(read[main], 'the main piece').merged };
}

const isReversed = (piece: Piece | undefined): boolean => !!piece?.calls.some((c) => c.name === 'rev');

function piecesOf(source: ClipSource): Piece[] | { error: string } {
	if (source.drumStrings) return source.drumStrings.strings.map((s) => ({ text: s.literal.text, calls: s.calls }));
	if (source.literal) return [{ text: source.literal.text, calls: [] }];
	return { error: source.reason ?? 'no string' };
}

function readPiece(text: string): ReadPiece | { error: string } {
	const node = parseMini(text, { polymeter: true });
	if ('error' in node) return { error: `the string is not read: ${node.error}` };
	const items: MiniNode[] = node.t === 'stack' ? node.items : [node];
	const grid = items.filter((item) => item.t !== 'poly');
	const poly: DrumRow[] = [];
	for (const item of items) {
		if (item.t !== 'poly') continue;
		const rows = polyRows(item);
		if ('error' in rows) return rows;
		poly.push(...rows);
	}
	const gridNode: MiniNode | undefined = grid.length > 1 ? { t: 'stack', items: grid } : grid[0];
	if (gridNode && period(gridNode, 8) > 1) return { error: 'the drums change from cycle to cycle (< >): the step grid holds one cycle' };
	return { events: gridNode ? events(gridNode, 0) : [], poly, items: grid, merged: node.t !== 'stack' && node.t !== 'poly' };
}

/** The rows of one string on the grid, in the order the string names them, with the calls after it. */
function pieceRows(piece: Piece, read: ReadPiece, steps: number): DrumRow[] | { error: string } {
	// `"hh*8".rev()` plays each hit at its end turned around: its step is the last one it lasts, so it reads as it sounds.
	const played = isReversed(piece) ? read.events.map((e) => ({ ...e, begin: e.end - 1 / steps })) : read.events;
	const rows = [...rowsOnGrid(played, steps), ...read.poly.map((row) => normalRow(row, steps))];
	// A row written as `bd(3,8,2)` keeps its ring.
	for (const item of read.items) {
		if (item.t !== 'euclid' || item.node.t !== 'atom' || steps % item.n) continue;
		const sound = item.node.value;
		const row = rows.find((r) => r.sound === sound && r.rate === undefined);
		if (row && matchesEuclid(row.hits, item.k, item.n, item.r)) row.euclid = { k: item.k, n: item.n, r: item.r };
	}
	const order = rows.map((row, i) => ({ row, at: firstIndex(piece.text, row.sound), i }));
	const sorted = order.sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.row);
	const calls = readCalls(piece.calls);
	if ('error' in calls) return calls;
	for (const row of sorted) {
		if (calls.shuffle !== undefined && calls.shuffle !== rowRate(row, steps)) return { error: `.shuffle(${calls.shuffle}) on a row of ${rowRate(row, steps)} steps a cycle is not read` };
		if (calls.dir) row.dir = calls.dir;
		if (calls.swing) row.swing = calls.swing;
		if (calls.muted) row.muted = true;
	}
	return sorted;
}

/**
 * Hits of one cycle (start 0 to 1, the sound, the chance) on the smallest step grid of 16, 12, 32, 24, 48 or 64 that
 * holds them all. Rows in the order `order` gives. Also used for what the engine plays of a part that is read-only.
 */
export function drumsOnGrid(list: { begin: number; value: string; chance: number }[], order: (sound: string) => number = () => 0): { steps: number; rows: DrumRow[] } | { error: string } {
	const steps = gridSteps(list);
	if (typeof steps !== 'number') return steps;
	return inDrumOrder({ steps, rows: rowsOnGrid(list, steps, order) });
}

function gridSteps(list: { begin: number }[]): number | { error: string } {
	let slots = 1;
	for (const event of list) {
		const den = denominator(event.begin);
		if (den === undefined) return { error: 'a hit falls between the steps of a 64-step grid' };
		slots = lcm(slots, den);
	}
	const steps = [16, 12, 32, 24, 48, 64].find((s) => s % slots === 0);
	return steps ?? { error: 'the hits do not fall on a grid of 64 steps or fewer' };
}

function rowsOnGrid(list: { begin: number; value: string; chance: number }[], steps: number, order: (sound: string) => number = () => 0): DrumRow[] {
	const seen = [...new Set(list.map((e) => e.value))];
	const sounds = seen.map((sound, i) => ({ sound, at: order(sound), i })).sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.sound);
	const rows: DrumRow[] = sounds.map((sound) => ({ sound, hits: new Array(steps).fill(0) }));
	for (const event of list) {
		const row = rows.find((r) => r.sound === event.value)!;
		const at = Math.round(event.begin * steps) % steps;
		row.hits[at] = Math.max(row.hits[at] ?? 0, event.chance);
	}
	return rows;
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

/** How many tokens the shortest repeating part of the line has: all of them when nothing repeats. */
function repeatOf(tokens: string[]): number {
	const n = tokens.length;
	for (let candidate = 1; candidate < n; candidate++) if (n % candidate === 0 && tokens.every((t, i) => t === tokens[i % candidate])) return candidate;
	return n;
}

/** The line with every hit one step long, `[bd ~ ~ ~]*4`: `.rev()` turns `bd*4` into itself, and this one step by step. */
function stepByStep(tokens: string[]): string | undefined {
	if (tokens.every((t) => t === '~')) return undefined;
	const p = repeatOf(tokens);
	const unit = tokens.slice(0, p).join(' ');
	if (p === tokens.length) return unit;
	return `${p > 1 ? `[${unit}]` : unit}*${tokens.length / p}`;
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
	const p = repeatOf(tokens);
	const reps = n / p;
	if (reps > 1) {
		const unit = reduce(tokens.slice(0, p));
		if (unit.length === 1) return `${unit[0]}*${reps}`;
		if (plain.length > 4) return `[${unit.join(' ')}]*${reps}`;
	}
	return plain.join(' ');
}

/** One row as text: a polymeter for its own meter, its Euclid form when the ring set it (or it is long and is one exactly), else `compact`. */
function rowText(row: DrumRow, steps: number): string | undefined {
	if (ownMeter(row, steps)) return polyText(row, steps);
	const words = row.hits.map((h) => stepWord(row.sound, h));
	if (row.dir === 'backward') return stepByStep(words);
	const plain = compact(words);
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

/** The string for rows that play on the grid's way (all of them, unless some play their own way). */
export function writeDrums(drums: Drums): string {
	const { steps } = drums;
	const rows = drums.rows.filter((r) => !playsOwnWay(r));
	const shared = Array.from({ length: steps }, (_, i) => rows.filter((r) => (r.hits[i] ?? 0) > 0).length).some((count) => count > 1);
	if (drums.merged && !shared && !rows.some((r) => r.euclid || ownMeter(r, steps))) {
		const tokens = Array.from({ length: steps }, (_, i) => {
			const row = rows.find((r) => (r.hits[i] ?? 0) > 0);
			return row ? stepWord(row.sound, row.hits[i] ?? 0) : '~';
		});
		return compact(tokens) ?? '~';
	}
	const lines = rows.map((row) => rowText(row, steps)).filter((t): t is string => !!t);
	return lines.length ? lines.join(', ') : '~';
}

/**
 * The sound's argument as code: one string while every row plays the grid's way, else a `stack` of strings in the
 * order of the rows, the rows between two that play their own way together in one string.
 */
export function writeDrumCode(drums: Drums): string {
	if (!drums.rows.some(playsOwnWay)) return `"${writeDrums(drums)}"`;
	const pieces: string[] = [];
	let run: DrumRow[] = [];
	const flush = () => {
		const text = run.length ? writeDrums({ ...drums, rows: run, merged: false }) : '~';
		if (text !== '~') pieces.push(`"${text}"`);
		run = [];
	};
	for (const row of drums.rows) {
		if (!playsOwnWay(row)) {
			run.push(row);
			continue;
		}
		flush();
		const text = rowText(row, drums.steps);
		if (text) pieces.push(`"${text}"${callsText(row, drums.steps)}`);
	}
	flush();
	if (!pieces.length) return '"~"';
	const [only] = pieces;
	return pieces.length === 1 && only !== undefined ? only : `stack(${pieces.join(', ')})`;
}

/** The edit that writes `drums` into the part's sound, or the reason it cannot be written. */
export function drumEdits(code: string, source: ClipSource, drums: Drums): { edits: TextEdit[] } | { refused: string } {
	const strings = source.drumStrings?.strings.map((s) => s.literal) ?? (source.literal ? [source.literal] : []);
	if (!strings.length) return { refused: source.reason ?? 'the sounds are not a string' };
	if (strings.some((l) => code.slice(l.from, l.to) !== l.text)) return { refused: 'the code changed' };
	// The grid holds one cycle: a string that became `< >` while the grid was open would be written over by it.
	const now = readDrums(source);
	if ('error' in now) return { refused: now.error };
	if (source.drumStrings) return { edits: [{ from: source.drumStrings.from, to: source.drumStrings.to, insert: writeDrumCode(drums) }] };
	const literal = source.literal!;
	if (!drums.rows.some(playsOwnWay)) return { edits: [{ from: literal.from, to: literal.to, insert: writeDrums(drums) }] };
	if (source.off && !source.clip) return { refused: 'a row that plays its own way (a direction, swing, muted) is its own string in a stack: turn the notes of the part on first' };
	return { edits: [{ from: literal.from - 1, to: literal.to + 1, insert: writeDrumCode(drums) }] };
}

// ---- edits of the model, shared by the page and the tests -----------------------------------------------------------

/** The rows in the order every grid shows them (`compareDrums`). Rows of one sound keep theirs. */
export function inDrumOrder<T extends { rows: DrumRow[] }>(drums: T): T {
	return { ...drums, rows: [...drums.rows].sort((a, b) => compareDrums(a.sound, b.sound)) };
}

/** A new row for `sound`, with a hit on the first step: the string has no way to say a sound that never plays. */
export function addRow(drums: Drums, sound: string): Drums {
	return inDrumOrder({ ...drums, rows: [...drums.rows, { sound, hits: Array.from({ length: drums.steps }, (_, step) => (step ? 0 : 1)) }] });
}

export const removeRow = (drums: Drums, row: number): Drums => ({ ...drums, rows: drums.rows.filter((_, index) => index !== row) });

/** A click on a cell: on at full chance, or off. A hand edit leaves the ring. */
export function toggleStep(drums: Drums, row: number, step: number): Drums {
	return withRow(drums, row, (r) => {
		const hits = [...r.hits];
		hits[step] = (hits[step] ?? 0) > 0 ? 0 : 1;
		return { ...withoutRing(r), hits };
	});
}

/** A right-click on an on cell: its chance goes 1 -> 0.75 -> 0.5 -> 0.25 -> 1. An off cell comes on at 0.5. */
export function cycleChance(drums: Drums, row: number, step: number): Drums {
	return withRow(drums, row, (r) => {
		const hits = [...r.hits];
		const now = hits[step] ?? 0;
		const index = CHANCES.findIndex((c) => Math.abs(c - now) < 1e-6);
		hits[step] = now === 0 ? 0.5 : must(CHANCES[(index + 1) % CHANCES.length], 'the next chance');
		return { ...withoutRing(r), hits };
	});
}

/**
 * The Euclid ring: the row becomes `k` hits over `n` steps turned `r`, stretched to the grid. `n` must divide the
 * steps. A row with its own length gets the hits over its length, written as steps.
 */
export function setEuclid(drums: Drums, row: number, k: number, n: number, r: number): Drums {
	const target = drums.rows[row];
	const own = target?.rate !== undefined;
	const length = own ? target.hits.length : drums.steps;
	if (![k, n, r].every(Number.isInteger) || n < 1 || length % n) return drums;
	k = Math.max(0, Math.min(n, k));
	r = ((r % n) + n) % n;
	if (own) return withRow(drums, row, (old) => euclidOnOwnRow(old, k, n, r));
	const every = drums.steps / n;
	const pattern = euclid(k, n, r);
	return withRow(drums, row, (old) => ({
		...old,
		hits: Array.from({ length: drums.steps }, (_, i) => (i % every === 0 && pattern[i / every] ? 1 : 0)),
		euclid: { k, n, r },
	}));
}

/** Another step count: hits that fall on the new grid stay, the others go. A ring that does not fit is dropped. A row with its own meter keeps it. */
export function setSteps(drums: Drums, steps: number): Drums {
	return {
		...drums,
		steps,
		rows: drums.rows.map((row) => {
			if (row.rate !== undefined) return normalRow(row, steps);
			const hits = new Array(steps).fill(0);
			row.hits.forEach((h, i) => {
				const at = (i * steps) / row.hits.length;
				if (h > 0 && Number.isInteger(at)) hits[at] = h;
			});
			const { euclid: ring, ...rest } = row;
			return { ...rest, hits, ...(ring && steps % ring.n === 0 ? { euclid: ring } : {}) };
		}),
	};
}

/** The step counts the ring's `n` can take on a row of `steps`: its divisors from 2. */
export function ringSizes(steps: number): number[] {
	const out: number[] = [];
	for (let n = 2; n <= steps; n++) if (steps % n === 0) out.push(n);
	return out;
}

/** What the ring shows for a row: its own `(k, n, r)`, or one found in its hits, or its hits over the whole row. */
export function ringOf(drums: Drums, row: number): { k: number; n: number; r: number; euclid: boolean } {
	const r = drums.rows[row];
	if (!r) return { k: 0, n: drums.steps, r: 0, euclid: false };
	if (r.euclid) return { ...r.euclid, euclid: true };
	const found = findEuclid(r.hits.map((h) => h > 0));
	if (found) return { ...found, euclid: false };
	return { k: r.hits.filter((h) => h > 0).length, n: r.hits.length, r: 0, euclid: false };
}

function withoutRing(row: DrumRow): DrumRow {
	const { euclid: _euclid, ...rest } = row;
	return rest;
}

function withRow(drums: Drums, row: number, change: (r: DrumRow) => DrumRow): Drums {
	return { ...drums, rows: drums.rows.map((r, i) => (i === row ? change(r) : r)) };
}
