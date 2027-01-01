// The keys of a keyboard on the screen (src/clip/keys.ts): how many fit, and which are where.
import { degreeToMidi } from './pianoroll.ts';

const WHITE = [0, 2, 4, 5, 7, 9, 11];
/** A white key no finger misses, in pixels. */
const KEY_WIDTH = 42;
/** Two rows when each is at least this high. */
const ROW_HEIGHT = 150;
const LOWEST = 0;
const HIGHEST = 127;

export interface PianoKey {
	pitch: number;
	black: boolean;
	/** Percent of the row's width. */
	left: number;
	width: number;
}

/** Whole octaves a row, and rows: one above the other on a phone held upright. */
export function pianoSize(width: number, height: number): { octaves: number; rows: number } {
	return { octaves: Math.max(1, Math.min(4, Math.floor((width / KEY_WIDTH - 1) / 7))), rows: height >= 2 * ROW_HEIGHT ? 2 : 1 };
}

/** A row from the C `from` up to the C `octaves` higher. The black keys come last: they lie over the white ones. */
export function pianoRow(from: number, octaves: number): PianoKey[] {
	const width = 100 / (octaves * 7 + 1);
	const white = Array.from({ length: octaves * 7 + 1 }, (_, i) => ({ pitch: from + 12 * Math.floor(i / 7) + (WHITE[i % 7] ?? 0), black: false, left: i * width, width }));
	const black = white.slice(0, -1).filter(({ pitch }) => ![4, 11].includes(pitch % 12)).map(({ pitch, left }) => ({ pitch: pitch + 1, black: true, left: left + width * 0.68, width: width * 0.64 }));
	return [...white, ...black].filter(({ pitch }) => pitch >= LOWEST && pitch <= HIGHEST);
}

/** The C the keyboard starts at, so the notes of the clip are on it: `octaves` in all, c3 and up for an empty clip. */
export function pianoStart(pitches: readonly number[], octaves: number): number {
	if (!pitches.length) return 48;
	const middle = (Math.min(...pitches) + Math.max(...pitches)) / 2;
	return clampStart(Math.round((middle - octaves * 6) / 12) * 12, octaves);
}

export const clampStart = (start: number, octaves: number): number => Math.max(LOWEST, Math.min(120 - 12 * octaves, start));

/** The pitch classes of a scale, and its root. */
export function scaleClasses(scale: { root: number; steps: number[] } | undefined): { root: number; classes: Set<number> } | undefined {
	if (!scale) return undefined;
	return { root: ((scale.root % 12) + 12) % 12, classes: new Set(scale.steps.map((_, degree) => ((degreeToMidi(degree, scale) % 12) + 12) % 12)) };
}
