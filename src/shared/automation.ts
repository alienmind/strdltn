// Automation of sliders (DAW-9): lanes of breakpoints by cycle, how a take is merged into a lane, and the edits of the
// Arrangement view. Pure. The song holds the lanes as code (autoCode.ts); the host records
// (src/extension/automation.ts), the Arrangement view draws and edits (src/arrangement/panel.ts). The JSON file of older
// builds is only read, for its one-time import. See "Automation" in doc/ARCHITECTURE.md.
import type { MixerModel } from './chains.ts';
import { must } from './must.ts';

/**
 * A breakpoint: the cycle of the song (from its start, after the `arrange()` loop is taken off) and the slider's value.
 * `bend` shapes the segment from this point to the next: the value goes as t^bend over it (t from 0 to 1), so 1 or none
 * is straight, under 1 rises early, over 1 late. The song writes it `saw.pow(bend)` (autoCode.ts).
 */
export type Point = [cycle: number, value: number, bend?: number];

/** The bends a segment may take: a curve steeper than this reads as a step. */
export const MIN_BEND = 1 / 16;
export const MAX_BEND = 16;

/** A bend to 2 decimals inside its range, or undefined for a straight segment (or a bend that is not a number). */
export function cleanBend(bend: unknown): number | undefined {
	if (typeof bend !== 'number' || !Number.isFinite(bend) || bend <= 0) return undefined;
	const clamped = Math.min(MAX_BEND, Math.max(MIN_BEND, bend));
	return Math.abs(Math.log2(clamped)) < 0.05 ? undefined : Math.round(clamped * 100) / 100;
}

/** A copy of a point, with its bend when it has one. */
export function copyPoint(p: Point): Point {
	const bend = cleanBend(p[2]);
	return bend === undefined ? [p[0], p[1]] : [p[0], p[1], bend];
}

export interface AutomationLane {
	/** Sorted by cycle. Two points on one cycle are a step: the value jumps there. */
	points: Point[];
	/** False after the slider was moved by hand while the lane played (Live's override), until re-enabled. */
	on: boolean;
}

export interface AutomationFile {
	version: 1;
	/** By the slider's name: its constant (`KICK_VOL`), else `<part>.<call>` (`bass.lpf`). */
	lanes: Record<string, AutomationLane>;
}

/** The most points a second a recording keeps: the design says 50. A drag sends one a frame, about 60. */
export const MAX_RATE = 50;

/** Points closer than this to the straight line between their neighbours are dropped, as a share of the slider's range. */
export const SIMPLIFY = 0.002;

export function emptyAutomation(): AutomationFile {
	return { version: 1, lanes: {} };
}

/** `songs/foo.strudel` -> `songs/foo.arrangement.json`. Works on paths and URI paths. */
export function automationPath(songPath: string): string {
	return songPath.replace(/\.strudel$/i, '') + '.arrangement.json';
}

/** Rounded for the file: a cycle to 1/10000 (0.2 ms at 0.5 cps), a value to 4 decimals. Also turns -0 into 0. */
export function roundPoint([cycle, value, bend]: Point): Point {
	return copyPoint([Math.round(cycle * 1e4) / 1e4 || 0, Math.round(value * 1e4) / 1e4 || 0, bend]);
}

/**
 * The value of a lane at `cycle`: linear between points, the first value before the first point, the last after the
 * last. On a step (two points on one cycle) the later point wins from that cycle on. Undefined for an empty lane.
 */
export function valueAt(points: readonly Point[], cycle: number): number | undefined {
	const first = points[0];
	if (!first) return undefined;
	if (cycle < first[0]) return first[1];
	// The last point at or before `cycle`.
	let low = 0;
	let high = points.length - 1;
	while (low < high) {
		const mid = (low + high + 1) >> 1;
		if (must(points[mid], 'the middle point')[0] <= cycle) low = mid;
		else high = mid - 1;
	}
	const a = must(points[low], 'the point before the cycle');
	const b = points[low + 1];
	if (!b || b[0] === a[0]) return a[1];
	const t = (cycle - a[0]) / (b[0] - a[0]);
	return a[1] + (b[1] - a[1]) * (a[2] ? t ** a[2] : t);
}

/**
 * At most one point per `minGap` cycles (MAX_RATE a second: `cps / MAX_RATE`), keeping the first and the last. Points come
 * in the order they were heard, which within one run is the order of their cycles.
 */
export function thin(points: readonly Point[], minGap: number): Point[] {
	const first = points[0];
	const last = points[points.length - 1];
	if (points.length <= 2 || !(minGap > 0) || !first || !last) return points.map((p) => [p[0], p[1]]);
	const kept: Point[] = [[first[0], first[1]]];
	let keptCycle = first[0];
	for (const point of points.slice(1, -1)) {
		if (point[0] - keptCycle < minGap) continue;
		kept.push([point[0], point[1]]);
		keptCycle = point[0];
	}
	// The last point always stays: it is where the hand stopped. It takes the place of a kept point too close to it.
	if (kept.length > 1 && last[0] - keptCycle < minGap) kept.pop();
	kept.push([last[0], last[1]]);
	return kept;
}

/**
 * Drops the points that lie on the straight line between the ones kept around them, within `tolerance` of the value
 * (Ramer-Douglas-Peucker, measured as the vertical distance). A slow drag is mostly straight lines; a held value is two
 * points.
 */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
	if (points.length <= 2) return points.map(copyPoint);
	// A point that starts a curve, and the one that ends it, are never on a straight line: they stay.
	const keep = points.map((p, i) => i === 0 || i === points.length - 1 || !!p[2] || !!points[i - 1]?.[2]);
	const stack: [number, number][] = [[0, points.length - 1]];
	while (stack.length) {
		const [first, last] = stack.pop()!;
		const [x0, y0] = must(points[first], 'the first point of the span');
		const [x1, y1] = must(points[last], 'the last point of the span');
		let worst = -1;
		let at = -1;
		for (let i = first + 1; i < last; i++) {
			const [x, y] = must(points[i], 'a point inside the span');
			const line = x1 === x0 ? (Math.abs(y - y0) < Math.abs(y - y1) ? y0 : y1) : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
			const distance = Math.abs(y - line);
			if (distance > worst) {
				worst = distance;
				at = i;
			}
		}
		if (at >= 0 && worst > tolerance) {
			keep[at] = true;
			stack.push([first, at], [at, last]);
		}
	}
	return points.filter((_, i) => keep[i]).map(copyPoint);
}

/** Sorted by cycle (stable, so a step keeps its order), finite only, rounded, without repeats, at most two points per cycle. */
export function cleanPoints(points: readonly Point[]): Point[] {
	const sorted = points
		.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
		.map(roundPoint)
		.map((p, i) => ({ p, i }))
		.sort((a, b) => a.p[0] - b.p[0] || a.i - b.i)
		.map(({ p }) => p);
	const out: Point[] = [];
	for (const point of sorted) {
		const last = out[out.length - 1];
		if (last && last[0] === point[0] && last[1] === point[1]) {
			// The end of one segment and the start of the next are the same point. The bend belongs to the segment
			// that starts there, so it must not go with the repeat.
			if (point[2] !== undefined) out[out.length - 1] = point;
			continue;
		}
		// Three or more on one cycle: the middle ones are never heard. The first and the last make the step.
		const before = out[out.length - 2];
		if (last && before && before[0] === point[0] && last[0] === point[0]) out[out.length - 1] = point;
		else out.push(point);
	}
	return out;
}

/** One stretch of a recording without a jump of the clock: from the first move (or the jump) to the stop (or the next jump). */
export interface TakeRun {
	from: number;
	to: number;
	/** What was heard, in the order it came. */
	points: Point[];
}

/**
 * A recording into a lane: over each run's cycles the take replaces what was there (punch-in), the rest stays. The value
 * after the last move is held to the run's end; the old curve goes on after it from its own value there.
 */
export function punchIn(existing: readonly Point[], run: TakeRun, options: { minGap: number; tolerance: number }): Point[] {
	const { from, to } = run;
	const take = simplify(
		thin(
			run.points.filter((p) => p[0] >= from && p[0] <= to),
			options.minGap,
		),
		options.tolerance,
	);
	const last = take[take.length - 1];
	if (!last) return cleanPoints(existing);
	// A bend cut at `from` is the same bend on the shorter segment. The part of a bent segment after `to` has no
	// single exponent, so it resumes as a straight line.
	const out: Point[] = existing.filter((p) => p[0] < from).map(copyPoint);
	// The old curve up to `from`, then the take: a step there when the hand moved at once.
	if (existing.length) out.push([from, valueAt(existing, from)!]);
	out.push(...take);
	if (last[0] < to) out.push([to, last[1]]);
	if (existing.length) {
		const resume = valueAt(existing, to)!;
		if (resume !== last[1] || existing.some((p) => p[0] > to)) out.push([to, resume]);
		out.push(...existing.filter((p) => p[0] > to).map(copyPoint));
	}
	return cleanPoints(out);
}

/** Several runs in the order they were recorded. */
export function mergeTake(existing: readonly Point[], runs: readonly TakeRun[], options: { minGap: number; tolerance: number }): Point[] {
	let points = cleanPoints(existing);
	for (const run of runs) points = punchIn(points, run, options);
	return points;
}

/** The cycle of the song: the scheduler counts on past the end, and `arrange()` loops. No length: the cycle as it is. */
export function songCycle(cycle: number, length: number | undefined): number {
	if (!Number.isFinite(cycle) || cycle < 0) return 0;
	return length && length > 0 ? cycle % length : cycle;
}

/**
 * The name of each slider of a song, by index: its constant (`const KICK_VOL = slider(...)`), else the part and the call
 * it feeds (`bass.lpf`), else `slider 3`. A name taken twice gets ` 2`, ` 3`. The text offset is never part of the name:
 * it changes with every edit above the slider.
 */
export function sliderKeys(model: Pick<MixerModel, 'sliders' | 'chains'>): string[] {
	const seen = new Map<string, number>();
	return model.sliders.map((slider, index) => {
		const first = slider.chains[0];
		const chain = first === undefined ? undefined : model.chains[first];
		const base = slider.constant ?? (chain?.name && slider.label ? `${chain.name}.${slider.label}` : `slider ${index + 1}`);
		const count = (seen.get(base) ?? 0) + 1;
		seen.set(base, count);
		return count === 1 ? base : `${base} ${count}`;
	});
}

/** Reads `<song>.arrangement.json` of an older build, for its import. A lane that is not well formed is left out and named in `problems`; nothing throws. */
export function parseAutomation(text: string): { file: AutomationFile; problems: string[] } {
	const problems: string[] = [];
	const file = emptyAutomation();
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (error) {
		return { file, problems: [`not JSON: ${(error as Error).message}`] };
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) return { file, problems: ['not a JSON object'] };
	const record = data as Record<string, unknown>;
	if (record.version !== 1) problems.push(`version ${JSON.stringify(record.version)}, read as version 1`);
	const lanes = record.lanes;
	if (lanes === undefined) return { file, problems };
	if (!lanes || typeof lanes !== 'object' || Array.isArray(lanes)) return { file, problems: [...problems, '"lanes" is not an object'] };
	for (const [name, lane] of Object.entries(lanes as Record<string, unknown>)) {
		if (!lane || typeof lane !== 'object' || Array.isArray(lane)) {
			problems.push(`lane ${name}: not an object`);
			continue;
		}
		const { points, on } = lane as { points?: unknown; on?: unknown };
		if (!Array.isArray(points)) {
			problems.push(`lane ${name}: "points" is not a list`);
			continue;
		}
		const good = points.filter((p): p is Point => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
		if (good.length !== points.length) problems.push(`lane ${name}: ${points.length - good.length} points that are not [cycle, value] left out`);
		file.lanes[name] = { points: cleanPoints(good), on: on !== false };
	}
	return { file, problems };
}

// ---- editing in the Arrangement view --------------------------------------------------------------------------------

/** The snap of the lanes: a beat (a quarter cycle) when the view shows beats, else a bar. */
export function snapCycle(cycle: number, grid: number | undefined): number {
	if (!grid || !(grid > 0)) return cycle;
	return Math.round(cycle / grid) * grid;
}

export function clampValue(value: number, min: number, max: number): number {
	const low = Math.min(min, max);
	const high = Math.max(min, max);
	return Math.min(high, Math.max(low, value));
}

/** Adds a point where it belongs; returns the lane and the index of the new point. */
export function addPoint(points: readonly Point[], point: Point): { points: Point[]; index: number } {
	const p = roundPoint(point);
	let index = points.findIndex((q) => q[0] > p[0]);
	if (index < 0) index = points.length;
	const out = points.map(copyPoint);
	out.splice(index, 0, p);
	return { points: out, index };
}

/** Moves point `index`, held between its neighbours in time so the order stays. */
export function movePoint(points: readonly Point[], index: number, point: Point): Point[] {
	const moved = points[index];
	if (!moved) return points.map(copyPoint);
	const low = points[index - 1]?.[0] ?? 0;
	const high = points[index + 1]?.[0] ?? Infinity;
	const out = points.map(copyPoint);
	out[index] = roundPoint([Math.min(high, Math.max(low, point[0])), point[1], moved[2]]);
	return out;
}

export function removePoint(points: readonly Point[], index: number): Point[] {
	return points.filter((_, i) => i !== index).map(copyPoint);
}

/** The value as the slider takes it: inside its range, on its step when it has one, at most 4 decimals. */
export function sliderValue(value: number, slider: { min: number; max: number; step?: number }): number {
	let v = clampValue(value, slider.min, slider.max);
	if (slider.step && slider.step > 0) v = Math.round((v - slider.min) / slider.step) * slider.step + slider.min;
	return Math.round(v * 1e4) / 1e4 || 0;
}

// ---- messages of the Arrangement view about automation --------------------------------------------------------------

/** One lane as the Arrangement view draws it. */
export interface AutomationLaneView {
	key: string;
	points: Point[];
	on: boolean;
	/** The slider's range; for a lane whose slider is not in the song, the range of its points. */
	min: number;
	max: number;
	/** The color of the first part that uses the slider, and that part's index: the row it is drawn on over the parts. */
	color?: string;
	chain?: number;
}

export interface AutomationView {
	lanes: AutomationLaneView[];
	/** Record Automation is armed. */
	armed: boolean;
	/** Armed and the song plays: moves are being recorded. */
	recording: boolean;
	/** A lane was turned off by a move by hand: Re-enable lights. */
	overridden: boolean;
}
