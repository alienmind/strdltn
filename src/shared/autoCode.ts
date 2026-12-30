// Automation lanes written in the song, in place of the slider they move, as the LFO drawer writes its curves
// (marks.ts):
//
//   .gain(arrange([4, saw.range(0.2, 0.8).slow(4)], [12, "0.8"])/*auto VOL*/)      on: the curve plays
//   .gain(VOL/*auto off arrange([4, saw.range(0.2, 0.8).slow(4)], [12, "0.8"])*/)  off: the slider plays, the curve waits
//
// `arrange` plays each segment's own first N cycles over its N cycles (@strudel/core 1.2.6 `pattern.mjs`), so
// `saw.range(a, b).slow(n)` is one straight ramp from a to b, `saw.pow(k).range(a, b).slow(n)` the same ramp bent (the value
// goes as t^k; `pow` is a pattern operator of @strudel/core 1.2.6 `pattern.mjs`), and a quoted number holds. Measured with fractional
// lengths too. The segments add up to the song's length, so the curve loops with the song. A number is quoted because
// `arrange` calls `.fast()` on each segment, which a bare number does not have and a mini-notation string does.
//
// To change the behavior, add a case to autoCode.test.ts first.
import { cleanBend, cleanPoints, CURVE_GRID, type Point, simplify, sliderKeys, valueAt } from './automation.ts';
import { type Edits, readChains } from './chains.ts';
import { markKeys, type Placed, placeMarks, replacedSliders, sliderSiteEdits, sortEdits, sourceRange } from './marks.ts';
import { must } from './must.ts';


/** How far a written curve may stray from the take, as a share of the slider's range: a hand on a fader wobbles by more. */
export const CODE_TOLERANCE = 0.01;

/** The most segments a recorded curve keeps, so the line stays readable. A curve drawn by hand may have more. */
export const MAX_SEGMENTS = 16;

/** A stretch of a curve: `cycles` long, from `from` to `to` in a straight line (or bent by `bend`), a hold when they are equal. */
export interface Segment {
	cycles: number;
	from: number;
	to: number;
	bend?: number;
}

const round = (n: number, decimals = 4) => Math.round(n * 10 ** decimals) / 10 ** decimals || 0;
const text = (n: number) => String(round(n));

/**
 * The segments of a curve: a hold before the first point, a ramp or a hold between two points, a step where two points
 * share a cycle, and a hold after the last to `length`. Points past `length` are cut there. Cycles go to CURVE_GRID.
 */
export function curveSegments(points: readonly Point[], length?: number): Segment[] {
	let clean = cleanPoints(points.map(([c, v, bend]): Point => [Math.round(c / CURVE_GRID) * CURVE_GRID, v, bend]));
	const head = clean[0];
	if (!head) return [];
	if (length && length > 0) {
		const inside = clean.filter((p) => p[0] < length);
		const end = valueAt(clean, length)!;
		clean = cleanPoints([...(inside.length ? inside : [[0, head[1]] as Point]), [length, end]]);
	}
	const first = must(clean[0], 'the first point of a curve');
	const segments: Segment[] = [];
	const push = (cycles: number, from: number, to: number, bend?: number) => {
		if (!(cycles > 0)) return;
		const last = segments[segments.length - 1];
		if (last && last.from === last.to && from === to && last.to === from) last.cycles = round(last.cycles + cycles);
		else segments.push({ cycles: round(cycles), from: round(from), to: round(to), ...(from !== to && cleanBend(bend) ? { bend: cleanBend(bend) } : {}) });
	};
	if (first[0] > 0) push(first[0], first[1], first[1]);
	let last = first;
	for (const point of clean.slice(1)) {
		push(point[0] - last[0], last[1], point[1], last[2]);
		last = point;
	}
	const end = length && length > 0 ? length : Math.max(1, Math.ceil(last[0]));
	if (end > last[0]) push(end - last[0], last[1], last[1]);
	return segments;
}

/** The breakpoints of the segments, from cycle 0, without the points a straight line passes through. */
export function segmentPoints(segments: readonly Segment[]): Point[] {
	const points: Point[] = [];
	let at = 0;
	for (const segment of segments) {
		points.push(segment.bend ? [round(at), segment.from, segment.bend] : [round(at), segment.from]);
		at += segment.cycles;
		points.push([round(at), segment.to]);
	}
	return simplify(cleanPoints(points), 0);
}

/** `arrange([4, saw.range(0.2, 0.8).slow(4)], [12, "0.8"])`. */
export function curveExpression(segments: readonly Segment[]): string {
	const ramp = (s: Segment) => `saw${s.bend ? `.pow(${text(s.bend)})` : ''}.range(${text(s.from)}, ${text(s.to)}).slow(${text(s.cycles)})`;
	const parts = segments.map((s) => `[${text(s.cycles)}, ${s.from === s.to ? `"${text(s.from)}"` : ramp(s)}]`);
	return `arrange(${parts.join(', ')})`;
}

const NUMBER = String.raw`\s*(-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*`;
const CURVE = String.raw`arrange\((?:\s*\[[^\[\]]*\]\s*,?)*\s*\)`;
const HOLD = new RegExp(String.raw`^\[${NUMBER},\s*"${NUMBER}"\s*\]$`);
const RAMP = new RegExp(String.raw`^\[${NUMBER},\s*saw(?:\.pow\(${NUMBER}\))?\.range\(${NUMBER},${NUMBER}\)(?:\.slow\(${NUMBER}\))?\s*\]$`);

/** The segments of `arrange(...)` as curveExpression writes it. Undefined when a segment is in another form. */
export function parseCurve(curve: string): Segment[] | undefined {
	const inner = curve.trim().replace(/^arrange\(/, '').replace(/\)$/, '');
	const items = inner.match(/\[[^[\]]*\]/g) ?? [];
	const segments: Segment[] = [];
	for (const item of items) {
		const hold = item.match(HOLD);
		if (hold) {
			const value = Number(hold[2]);
			segments.push({ cycles: Number(hold[1]), from: value, to: value });
			continue;
		}
		const ramp = item.match(RAMP);
		const cycles = Number(ramp?.[1]);
		const slow = ramp?.[5] === undefined ? 1 : Number(ramp[5]);
		// A saw slowed to another length than its segment is not one ramp.
		if (!ramp || Math.abs(slow - cycles) > 1e-6) return undefined;
		const bend = cleanBend(ramp[2] === undefined ? undefined : Number(ramp[2]));
		segments.push({ cycles, from: Number(ramp[3]), to: Number(ramp[4]), ...(bend ? { bend } : {}) });
	}
	return segments.length && segments.every((s) => s.cycles > 0 && Number.isFinite(s.from) && Number.isFinite(s.to)) ? segments : undefined;
}

export interface AutoMark extends Placed {
	/** The written curve or source and its comment. */
	from: number;
	to: number;
	/** What it replaced: a constant's name or the slider call as written. */
	source: string;
	/** True when the curve plays, false when the slider plays and the curve waits in the comment. */
	on: boolean;
	segments: Segment[];
	/** The lane's name (markKeys). */
	key: string;
}

const SOURCE = String.raw`slider\([^()]*\)(?:\.knob\(\s*\d+\s*\))?|\b[A-Za-z_$][\w$]*`;
const ON = new RegExp(String.raw`(${CURVE})\/\*auto (?!off )([\s\S]*?)\*\/`, 'g');
const OFF = new RegExp(String.raw`(${SOURCE})\/\*auto off (${CURVE})\s*\*\/`, 'g');

/** Every automation mark in the song, in the order of the code. A mark whose curve does not read is left out. */
export function readAutoMarks(code: string): AutoMark[] {
	const found: Omit<AutoMark, 'key'>[] = [];
	for (const match of code.matchAll(ON)) {
		const [all, curve = '', source = ''] = match;
		const segments = parseCurve(curve);
		if (segments) found.push({ from: match.index!, to: match.index! + all.length, source: source.trim(), on: true, segments });
	}
	for (const match of code.matchAll(OFF)) {
		const [all, source = '', curve = ''] = match;
		const segments = parseCurve(curve);
		if (segments) found.push({ from: match.index!, to: match.index! + all.length, source: source.trim(), on: false, segments });
	}
	found.sort((a, b) => a.from - b.from);
	const placed = placeMarks(code, found);
	const model = readChains(code);
	const keys = markKeys(code, placed, 'error' in model ? undefined : model);
	return placed.map((mark, i) => ({ ...mark, key: must(keys[i], 'the key of a mark') }));
}

/** One lane: the marks of one slider, read from the first. */
export interface AutoLane {
	key: string;
	on: boolean;
	points: Point[];
	min: number;
	max: number;
	step?: number;
	/** The first part it is in, by index. */
	chain?: number;
}

/**
 * The points without the end of the last hold. A curve holds its last value to the song's end by itself, so that point
 * is not one of the user's: taken out, it would be written again.
 */
function withoutHeldEnd(points: Point[]): Point[] {
	const [before, last] = points.slice(-2);
	return before && last && before[1] === last[1] && before[0] < last[0] ? points.slice(0, -1) : points;
}

/** The lanes of the song, by name. A lane on in one place and off in another counts as off. */
export function readAutoLanes(code: string): AutoLane[] {
	const marks = readAutoMarks(code);
	const model = readChains(code);
	const lanes = new Map<string, AutoLane>();
	for (const mark of marks) {
		const lane = lanes.get(mark.key);
		if (lane) {
			lane.on &&= mark.on;
			continue;
		}
		const points = withoutHeldEnd(segmentPoints(mark.segments));
		const values = points.map((p) => p[1]);
		const range = sourceRange(mark.source, 'error' in model ? undefined : model);
		lanes.set(mark.key, {
			key: mark.key,
			on: mark.on,
			points,
			min: range?.min ?? Math.min(0, ...values),
			max: range?.max ?? Math.max(1, ...values),
			...(range?.step !== undefined ? { step: range.step } : {}),
			...(mark.chain !== undefined ? { chain: mark.chain } : {}),
		});
	}
	return [...lanes.values()];
}

/**
 * Writes lane `key`: its curve on or off at every mark of the slider, or, when the song has no mark of it yet, in place
 * of the slider of that name (an inline one where it is, a constant where the parts use it). No points: the slider goes
 * back where the marks were. `length` is the song's length in cycles, when it has one.
 */
export function autoWriteEdits(code: string, key: string, points: readonly Point[], options: { on: boolean; length?: number }): Edits {
	const marks = readAutoMarks(code).filter((mark) => mark.key === key);
	const segments = curveSegments(points, options.length);
	const write = (source: string) => markText(source, segments, options.on);
	if (marks.length) {
		const edits = sortEdits(marks.map((mark) => ({ from: mark.from, to: mark.to, insert: write(mark.source) })));
		return edits ? { edits } : { refused: 'Two automation marks overlap' };
	}
	if (!segments.length) return { edits: [] };
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const index = sliderKeys(model, replacedSliders(code)).indexOf(key);
	if (index < 0) return { refused: `The song has no slider ${key}` };
	return sliderSiteEdits(code, index, write);
}

/** A mark as written: the curve plays and the slider waits in the comment, or (off) the other way round. */
function markText(source: string, segments: readonly Segment[], on: boolean): string {
	if (!segments.length) return source;
	const curve = curveExpression(segments);
	return on ? `${curve}/*auto ${source}*/` : `${source}/*auto off ${curve}*/`;
}

/**
 * Every curve of the song made `length` cycles long, for a new song length: a ramp that crosses the new end stops at its
 * value there, and the last value holds to a later end. A curve that has the length already is left as written.
 */
export function fitCurveEdits(code: string, length: number): Edits {
	const edits = readAutoMarks(code).flatMap((mark) => {
		const total = mark.segments.reduce((sum, segment) => sum + segment.cycles, 0);
		if (Math.abs(total - length) < 1e-9) return [];
		return [{ from: mark.from, to: mark.to, insert: markText(mark.source, curveSegments(segmentPoints(mark.segments), length), mark.on) }];
	});
	const sorted = sortEdits(edits);
	return sorted ? { edits: sorted } : { refused: 'Two automation marks overlap' };
}

/** A piece of a new time line: bars `from` to `to` of the old one, or the last value held for some bars. */
export type Stretch = { from: number; to: number } | { hold: number };

/** The part of a segment from share `a` to share `b` of it. A bent one that is cut goes on as a straight line. */
function cutSegment(segment: Segment, a: number, b: number): Segment {
	if (a <= 0 && b >= 1) return segment;
	const value = (t: number) => segment.from + (segment.to - segment.from) * (segment.bend ? t ** segment.bend : t);
	return { cycles: segment.cycles * (b - a), from: value(a), to: value(b) };
}

/** Every curve that lasts the song's `total` bars, on the time line `line` of `after` bars. */
export function retimeCurves(code: string, total: number, after: number, line: readonly Stretch[]): { from: number; to: number; insert: string }[] {
	return readAutoMarks(code).flatMap((mark) => {
		if (Math.abs(mark.segments.reduce((sum, segment) => sum + segment.cycles, 0) - total) > 1e-6) return [];
		const segments: Segment[] = [];
		for (const stretch of line) {
			if ('hold' in stretch) {
				const value = segments.at(-1)?.to ?? 0;
				segments.push({ cycles: stretch.hold, from: value, to: value });
				continue;
			}
			let start = 0;
			for (const segment of mark.segments) {
				const [a, b] = [Math.max(0, (stretch.from - start) / segment.cycles), Math.min(1, (stretch.to - start) / segment.cycles)];
				if (b - a > 1e-9) segments.push(cutSegment(segment, a, b));
				start += segment.cycles;
			}
		}
		return [{ from: mark.from, to: mark.to, insert: markText(mark.source, curveSegments(segmentPoints(segments), after), mark.on) }];
	});
}

/**
 * The points a recording writes: as few as stay within CODE_TOLERANCE of the take, then fewer until the curve has at most
 * MAX_SEGMENTS segments, so the line stays readable.
 */
export function reduceForCode(points: readonly Point[], range: number, length?: number): Point[] {
	let tolerance = CODE_TOLERANCE * (range || 1);
	let out = simplify(cleanPoints(points), tolerance);
	for (let i = 0; i < 20 && curveSegments(out, length).length > MAX_SEGMENTS; i++) {
		tolerance *= 2;
		out = simplify(out, tolerance);
	}
	return out;
}
