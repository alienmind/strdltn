// The shape edits of an automation lane in the Arrangement, as in Live: a segment dragged up or down, a segment bent into
// a curve, and a stretch drawn by hand. Pure; the editor (src/arrangement/editing.ts) calls these on the points it drags.
//
// To change the behavior, add a case to automationShape.test.ts first.
import { clampValue, cleanPoints, copyPoint, type Point, simplify } from './automation.ts';
import { must } from './must.ts';

/** The segment under `cycle`: the index of the point it starts at, or undefined before the first or after the last. */
export function segmentAt(points: readonly Point[], cycle: number): number | undefined {
	for (let i = 0; i + 1 < points.length; i++) {
		const a = points[i];
		const b = points[i + 1];
		if (a && b && a[0] <= cycle && cycle < b[0]) return i;
	}
	return undefined;
}

/** Segment `index` moved by `dv` from `start` (the points when the drag began): both of its ends, inside the range. */
export function moveSegment(start: readonly Point[], index: number, dv: number, min: number, max: number): Point[] {
	const out = start.map(copyPoint);
	for (const i of [index, index + 1]) {
		const point = out[i];
		// `out` is a copy of `start`, so the point still holds its value when the drag began.
		if (point) point[1] = Math.round(clampValue(point[1] + dv, min, max) * 1e4) / 1e4;
	}
	return out;
}

/**
 * Segment `index` bent by a vertical drag of `dy` pixels from `start` (up is negative): up pulls the middle of the
 * segment up, whichever way it goes. 40 pixels double or halve the bend.
 */
export function bendSegment(start: readonly Point[], index: number, dy: number): Point[] {
	const out = start.map(copyPoint);
	const a = out[index];
	const b = out[index + 1];
	if (!a || !b || a[1] === b[1]) return out;
	const rising = b[1] > a[1];
	const before = Math.log2(a[2] ?? 1);
	// The value goes as t^bend: under 1 it is early, so a rising segment bulges up; a falling one bulges up over 1.
	const exponent = before + (rising ? dy : -dy) / 40;
	return out.map((p, i) => (i === index ? copyPoint([p[0], p[1], 2 ** exponent]) : p));
}

/**
 * A stretch drawn by hand (`drawn`, in the order the pointer went) laid over the lane: the points inside the stretch go,
 * the drawing comes in as few points as stay within `tolerance` of it. The segment that led into the stretch is straight
 * now: its end moved.
 */
export function drawInto(points: readonly Point[], drawn: readonly Point[], tolerance: number): Point[] {
	const line = cleanPoints(drawn.map(([c, v]): Point => [c, v]));
	if (line.length < 2) return points.map(copyPoint);
	const from = must(line[0], 'the first drawn point')[0];
	const to = must(line[line.length - 1], 'the last drawn point')[0];
	const before = points.filter((p) => p[0] < from).map(copyPoint);
	const after = points.filter((p) => p[0] > to).map(copyPoint);
	const lead = before[before.length - 1];
	if (lead) before[before.length - 1] = [lead[0], lead[1]];
	return cleanPoints([...before, ...simplify(line, tolerance), ...after]);
}
