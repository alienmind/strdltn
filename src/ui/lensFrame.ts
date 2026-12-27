// What the pictures of the pattern functions share: the cycles each face shows, where a time stands across it, and the
// place of the line that runs through it with the song. The pictures themselves are in lensPlots.ts.
import type { Face } from '../shared/rack/faces.ts';
import { changedCycles, cyclesToShow, hapAt, type LensData, numbers, periodOf } from '../shared/rack/lens.ts';

export const PAD = 6;
/** The room at the left of two lanes for their names. */
export const NAMES = 24;
/** The room for the numbers of a scale. */
export const SCALE = NAMES + 6;
/** The room for the number of a cycle at the left of its line. */
export const COUNT = 12;

/** How many cycles a face shows at once. */
export function cyclesOf(face: Face, data: LensData): number {
	const most = (n: number) => Math.min(n, data.cycles);
	switch (face) {
		case 'cycles':
			return data.cycles;
		case 'stereo':
		case 'layers':
			return cyclesToShow(data, 1);
		case 'ring':
			return 1;
		case 'dice':
			return most(4);
		case 'gate':
			return Math.max(most(2), periodOf(data.control ?? data.after, data.cycles));
		case 'slices':
			return most(2);
		case 'picks':
			return periodOf(data.before, data.cycles);
		case 'fade':
			return periodOf(data.control ?? [], data.cycles);
		default:
			return cyclesToShow(data, 2);
	}
}

/** The cell of cycle `c` of `count` in the grid of the `cycles` face. */
export function cellOf(c: number, count: number, width: number, height: number): { x: number; y: number; w: number; h: number } {
	const columns = Math.ceil(count / 2);
	const [w, h] = [(width - 2 * PAD) / columns, (height - 2 * PAD) / 2];
	return { x: PAD + (c % columns) * w + 2, y: PAD + Math.floor(c / columns) * h + 2, w: w - 4, h: h - 4 };
}

export function ringOf(width: number, height: number): { cx: number; cy: number; outer: number; inner: number } {
	const [cx, cy] = [width / 2, height / 2];
	const outer = Math.min(cx, cy) - 11;
	return { cx, cy, outer, inner: outer * 0.58 };
}

/** A line of `length` from (x, y) down, turned by `turn` of a full circle. */
export interface PlayLine {
	x: number;
	y: number;
	length: number;
	turn?: number;
}

/** Where the line of the song stands at `at` cycles into the cycles shown; none for a face without time (keys). */
export function playLine(face: Face, data: LensData, at: number, width: number, height: number): PlayLine | undefined {
	if (at < 0 || at >= data.cycles) return undefined;
	const down = (left: number): PlayLine => ({ x: left + (at / data.cycles) * (width - left - PAD), y: PAD, length: height - 2 * PAD });
	const cycle = Math.floor(at);
	switch (face) {
		case 'keys':
			return undefined;
		case 'cycles': {
			const box = cellOf(cycle, changedCycles(data).length, width, height);
			return { x: box.x + 4 + (at - cycle) * (box.w - 7), y: box.y + 12, length: box.h - 13 };
		}
		case 'dice':
		case 'gate': {
			const h = (height - 2 * PAD) / data.cycles;
			return { x: PAD + COUNT + (at - cycle) * (width - 2 * PAD - COUNT), y: PAD + cycle * h, length: h - 2 };
		}
		case 'ring': {
			const { cx, cy, outer } = ringOf(width, height);
			// Straight up at the start of the cycle, then clockwise.
			return { x: cx, y: cy, length: outer + 6, turn: 0.5 + at };
		}
		case 'cables':
		case 'lanes':
		case 'stereo':
			return down(NAMES);
		case 'values':
			return down(numbers(data, data.cycles) ? SCALE : NAMES);
		case 'fade':
			return undefined;
		default:
			return down(PAD);
	}
}

/** What a picture lights for the moment `at`: while it stays the same, the picture need not be drawn again. */
export function litAt(face: Face, data: LensData, at: number | undefined): string {
	if (at === undefined) return '';
	if (face === 'cycles') return String(Math.floor(at));
	const list = face === 'picks' ? data.before : face === 'fade' ? (data.control ?? []) : [];
	return String(hapAt(list, at)?.b ?? '');
}
