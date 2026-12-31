// A list of numbers as a row of bars the hand can draw (src/ui/curveWindow.ts): `"<0.12@4 0.18@4 0.22>"`, a value per bar of
// the song, or `"[.14 .09 .14 .14]*4"`, a value per step of one bar. Written back in the same form, equal neighbours as one.

import { stepFor } from './numberStep.ts';

export interface ValueCurve {
	/** What one cell lasts: a bar of the song, or a step of every bar. */
	unit: 'bar' | 'step';
	cells: number[];
}

/** Where a list of numbers, or a plain number, is in the code. */
export interface CurvePlace {
	/** What is replaced: the inside of the quotes, or the number. */
	from: number;
	to: number;
	quoted: boolean;
	/** The call it is in (`gain`), or the const it is given to. */
	name: string;
	curve: ValueCurve;
}

/** The longest curve: more cells than pixels cannot be drawn. */
export const MAX_CELLS = 512;
export const STEP_CELLS = [4, 8, 16, 32];

const VALUE = /^(-?(?:\d+\.?\d*|\.\d+))(?:[@!](\d+))?$/;

/** The numbers of a sequence, each as often as it lasts: `0.2@4 .5!2 1`. Undefined for a rest or anything nested. */
function numbers(text: string): number[] | undefined {
	const out: number[] = [];
	for (const token of text.trim().split(/\s+/)) {
		const [, value, times = '1'] = VALUE.exec(token) ?? [];
		if (value === undefined || Number(times) < 1 || out.length + Number(times) > MAX_CELLS) return undefined;
		for (let i = 0; i < Number(times); i++) out.push(Number(value));
	}
	return out;
}

/** The curve a string of mini-notation is, or undefined. Its cells are the bars of `<a@4 b>`, else the steps of one bar. */
export function readCurve(text: string): ValueCurve | undefined {
	const bars = /^\s*<([^<>]*)>\s*$/.exec(text)?.[1];
	if (bars !== undefined) {
		const cells = numbers(bars);
		return cells && { unit: 'bar', cells };
	}
	const [, group, one, times = '1'] = /^\s*(?:\[([^[\]]*)\]|([^\s@!*]+))\*(\d+)\s*$/.exec(text) ?? [];
	const once = numbers(group ?? one ?? text);
	if (!once || once.length * Number(times) > MAX_CELLS || Number(times) < 1) return undefined;
	const cells = Array.from({ length: Number(times) }, () => once).flat();
	return { unit: cells.length === 1 ? 'bar' : 'step', cells };
}

/** The curve as mini-notation. */
export function writeCurve({ unit, cells }: ValueCurve): string {
	if (unit === 'bar') {
		const runs: { value: number; bars: number }[] = [];
		for (const value of cells) {
			const last = runs.at(-1);
			if (last?.value === value) last.bars++;
			else runs.push({ value, bars: 1 });
		}
		return `<${runs.map(({ value, bars }) => `${value}${bars > 1 ? `@${bars}` : ''}`).join(' ')}>`;
	}
	const n = cells.length;
	// A repeated part is written once: `[.14 .09]*8`.
	const period = Array.from({ length: n }, (_, i) => i + 1).find((p) => n % p === 0 && cells.every((value, i) => value === cells[i % p])) ?? n;
	const once = cells.slice(0, period).join(' ');
	return period === n ? once : period === 1 ? `${once}*${n}` : `[${once}]*${n / period}`;
}

/** The curve a value of the code is, its quotes included; undefined for a signal, a name or nested notation. */
export function curveOfText(text: string | undefined): ValueCurve | undefined {
	const inner = /^(["'`])([^"'`]*)\1$/.exec(text?.trim() ?? '')?.[2];
	return inner === undefined ? undefined : readCurve(inner);
}

/** The curve a plain number starts as: as many equal bars as the song has. */
export function flatCurve(value: number, bars: number): ValueCurve {
	return { unit: 'bar', cells: new Array<number>(Math.max(1, Math.min(MAX_CELLS, Math.ceil(bars)))).fill(value) };
}

/** The length `count` presses of + or - on: a bar each, or the next number of steps a bar is cut in. */
export function nextLength({ unit, cells }: ValueCurve, count: number): number {
	const { length } = cells;
	if (unit === 'bar') return length + count;
	const next = count > 0 ? STEP_CELLS.find((n) => n > length) : STEP_CELLS.findLast((n) => n < length);
	return next ?? length;
}

/** Calls whose numbers are no levels: notes, the choice of a sample, a slice, a bus. */
const NO_LEVEL = new Set(['note', 'n', 's', 'sound', 'slice', 'splice', 'chop', 'bank', 'chord', 'scale', 'orbit', 'duckorbit', 'setcpm', 'setcps', 'pick', 'mask', 'struct', 'segment', 'seg', 'fast', 'slow', 'ply']);

/**
 * The list of numbers at `offset`, or the plain number of a call there (`.gain(.2)`, which becomes a curve of `bars` equal
 * bars). `isParam` knows the calls whose number is a level.
 */
export function curveAt(code: string, offset: number, bars: number, isParam: (name: string) => boolean): CurvePlace | undefined {
	const start = code.lastIndexOf('\n', offset - 1) + 1;
	const end = code.indexOf('\n', offset) < 0 ? code.length : code.indexOf('\n', offset);
	const line = code.slice(start, end);
	const holds = (from: number, length: number) => start + from <= offset && offset <= start + from + length;
	for (const found of line.matchAll(/"([^"]*)"/g)) {
		if (!holds(found.index, found[0].length)) continue;
		const [, text = ''] = found;
		const before = line.slice(0, found.index);
		const name = /(\w+)\(\s*$/.exec(before)?.[1] ?? /\b(?:const|let|var)\s+(\w+)\s*=\s*$/.exec(before)?.[1];
		const curve = readCurve(text);
		if (!name || !curve || NO_LEVEL.has(name)) return undefined;
		const from = start + found.index + 1;
		return { from, to: from + text.length, quoted: true, name, curve };
	}
	for (const found of line.matchAll(/\.(\w+)\(\s*(-?(?:\d+\.?\d*|\.\d+))\s*\)/g)) {
		const [whole, name = '', number = ''] = found;
		if (!holds(found.index, whole.length) || NO_LEVEL.has(name) || !isParam(name)) continue;
		const from = start + found.index + whole.indexOf(number, name.length + 2);
		return { from, to: from + number.length, quoted: false, name, curve: flatCurve(Number(number), bars) };
	}
	return undefined;
}

/** The value at the top of the drawing: a round number with room over the highest, inside what the call takes. */
export function topOf(cells: readonly number[], most = Number.POSITIVE_INFINITY): number {
	const high = Math.max(...cells.map(Math.abs));
	if (high === 0) return Math.min(1, most);
	const wanted = high * 1.4;
	const ten = 10 ** Math.floor(Math.log10(wanted));
	const round = [1, 2, 5, 10].map((n) => n * ten).find((n) => n >= wanted) ?? wanted;
	// The highest value is always inside, also when a song by hand is over the range.
	return Number(Math.max(high, Math.min(most, round)).toPrecision(6));
}

/** A drawn value on steps of about a hundredth of a drawing `top` high: finer ones only make the list in the code long. */
export function drawnValue(value: number, top: number): number {
	const step = stepFor(top / 2);
	return Number((Math.round(value / step) * step).toPrecision(6));
}

/** The cells after the hand went from one point to another: each one passed gets the height the line has there. */
export function drawLine(cells: readonly number[], from: { cell: number; value: number }, to: { cell: number; value: number }): number[] {
	const out = [...cells];
	const step = to.cell < from.cell ? -1 : 1;
	for (let cell = from.cell; ; cell += step) {
		const part = from.cell === to.cell ? 1 : (cell - from.cell) / (to.cell - from.cell);
		if (cell >= 0 && cell < out.length) out[cell] = from.value + (to.value - from.value) * part;
		if (cell === to.cell) return out;
	}
}

/** Bars added at the end, as loud as the last, or taken off it; for steps the same shape on more or fewer of them. */
export function resizeCurve({ unit, cells }: ValueCurve, length: number): ValueCurve {
	const n = Math.max(1, Math.min(MAX_CELLS, Math.round(length)));
	const from = (i: number) => (unit === 'bar' ? Math.min(i, cells.length - 1) : Math.floor((i * cells.length) / n));
	return { unit, cells: Array.from({ length: n }, (_, i) => cells[from(i)] ?? 0) };
}
