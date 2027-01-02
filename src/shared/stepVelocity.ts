// How hard each step of a drum row is played. Full velocity is written nowhere, so a row nobody touched stays `"bd*4"`. A row
// with a softer hit is a string of its own with `.velocity("1 0.5 1 0.5")` right after it, which Strudel takes from the
// velocity string at the moment each hit starts.
import { type MiniNode, mod, events, parseMini, period } from './mini.ts';
import { compact } from './stepLine.ts';
import type { DrumRow } from './steps.ts';

const FULL = 1;
const STEP = 0.05;
const EPS = 1e-6;

type Row = Pick<DrumRow, 'hits' | 'velocity' | 'rate'>;

/** A velocity of 0 to 1 as it is written: in steps of 0.05, which a reader can take in. Only a step that is muted, at 0, is silent. */
export const writtenVelocity = (velocity: number): number => velocity === 0 ? 0 : Math.round(Math.max(STEP, Math.min(FULL, velocity)) / STEP) / (FULL / STEP);

export const velocityAt = ({ velocity }: Pick<DrumRow, 'velocity'>, step: number): number => velocity?.[step] ?? FULL;

/** The row with `velocity` for its steps: kept only while a hit has one that is not full. */
export function withVelocity<R extends Row>(row: R, velocity: readonly number[] | undefined): R {
	const { velocity: _old, ...plain } = row;
	const own = row.hits.map((hit, step) => (hit > 0 ? (velocity?.[step] ?? FULL) : FULL));
	return (own.some((one) => Math.abs(one - FULL) > EPS) ? { ...plain, velocity: own } : plain) as R;
}

const soft = (row: Row): boolean => row.hits.some((hit, step) => hit > 0 && Math.abs(velocityAt(row, step) - FULL) > EPS);
export const hasVelocity = (row: Row): boolean => !!row.velocity && soft(row);

/** The call after the row's string; empty while every hit is at full velocity. `own`: the row is written as a polymeter. */
export function velocityText(row: Row, steps: number, own: boolean): string {
	if (!hasVelocity(row)) return '';
	const words = row.hits.map((hit, step) => (hit > 0 ? `${Math.round(velocityAt(row, step) * 100) / 100}` : '~'));
	const [first = '1', ...others] = new Set(words.filter((word) => word !== '~'));
	if (!others.length) return `.velocity(${first})`;
	return `.velocity("${own ? `{${words.join(' ')}}%${row.rate ?? steps}` : compact(words)}")`;
}

/** What `.velocity(arg)` after a string says of a step at `cycle`, or of step `step` of a polymeter. */
export type VelocityRead = { all: number } | { bar: (cycle: number) => number } | { loop: number[]; rate: number };

const numberOf = (text: string): number | undefined => (text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : undefined);

function loopOf(node: Extract<MiniNode, { t: 'poly' }>): VelocityRead | undefined {
	const [lane, ...others] = node.lanes;
	if (!lane || others.length) return undefined;
	const loop = lane.map((item) => (item.t === 'atom' ? numberOf(item.value) : item.t === 'rest' ? FULL : undefined));
	return loop.every((one) => one !== undefined) ? { loop: loop as number[], rate: node.per } : undefined;
}

/** `arg`: the argument as code, a number or one string of numbers. Undefined: nothing the steps can hold. */
export function readVelocity(arg: string): VelocityRead | undefined {
	const all = numberOf(arg);
	if (all !== undefined) return { all };
	const text = /^(["'`])([^"'`]*)\1$/.exec(arg.trim())?.[2];
	const node = text === undefined ? undefined : parseMini(text, { polymeter: true });
	if (!node || 'error' in node) return undefined;
	if (node.t === 'poly') return loopOf(node);
	if (period(node, 8) > 1) return undefined;
	const list = events(node, 0).map(({ begin, end, value }) => ({ begin, end, value: numberOf(value) }));
	if (list.some(({ value }) => value === undefined)) return undefined;
	return { bar: (cycle) => list.find(({ begin, end }) => cycle >= begin - EPS && cycle < end - EPS)?.value ?? FULL };
}

/** The row with what was read. Undefined: its steps do not meet the same velocity each time they play. */
export function readOnto(row: DrumRow, read: VelocityRead, steps: number): DrumRow | undefined {
	const rate = row.rate ?? steps;
	const length = row.hits.length;
	if ('all' in read) return withVelocity(row, row.hits.map(() => read.all));
	if ('loop' in read) return read.rate === rate && length % read.loop.length === 0 ? withVelocity(row, row.hits.map((_, step) => read.loop[step % read.loop.length] ?? FULL)) : undefined;
	return length % rate ? undefined : withVelocity(row, row.hits.map((_, step) => read.bar(mod(step / rate, 1))));
}
