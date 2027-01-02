// The pads of a surface in Note mode. A melody part has its notes on them, in the scale of the song, each row three notes of the
// scale above the one below, as Live lays them out: a triad is always the same shape. Or its clip as a grid, a row for each
// note and a column for each step. A drum part has its Drum Rack in the bottom left corner (drumPads.ts) and, on a surface
// with eight rows, the steps of the picked sound above it.
import { degreeToMidi, readScale } from '../pianoroll.ts';
import { loopLight, loopPadAt, loopSteps, NEW_STEPS } from './loopPads.ts';
import type { LightColor } from './model.ts';
import type { Light } from './sessionPads.ts';
import { inRow, playing } from './stepPages.ts';

interface Grid {
	columns: number;
	rows: number;
}

export interface SurfaceKeys {
	/** The part that plays them. */
	part: string;
	color?: string;
	scale: { root: number; steps: number[] };
	/** Every note, each row a fourth above the one below; else the notes of the scale alone. */
	chromatic?: boolean;
}

/** The steps of one sound of a drum part, or of one note of a melody. */
export interface SurfaceSteps {
	sound: string;
	/** By step; empty: the part has no row for the sound yet. */
	hits: readonly number[];
	/** How hard each is played, 0 to 1. Missing: all full. */
	velocity?: readonly number[];
	/** Steps of a cycle. */
	rate: number;
	/** The song's cycle they start from: of a clip launched by hand, the one it landed on. */
	from?: number;
	/** What is played goes into them: the step that plays is red. */
	recording?: boolean;
}

const ROW_STEP = 3;
/** Semitones. */
const FOURTH = 5;
const OCTAVE = 12;
/** The bottom left pad is the root an octave under the one the scale is named with (C2 for C). */
const LOWEST = -OCTAVE;
/** The rows over the Drum Rack. */
const STEP_ROWS = 4;
const SOFT = 0.5;

const WHITE = '#ffffff';
const GREEN = '#00ff00';
const RED = '#ff0000';
/** A step that is there and silent. */
const MUTED = '#808080';

/** The step that plays. */
export const headColor = ({ recording }: Pick<SurfaceSteps, 'recording'>): string => (recording ? RED : GREEN);

export const DEFAULT_SCALE = 'C:major';

/** The scale the pads play: the song's, or C major when it has none that can be read. */
export const surfaceScale = (name: string | undefined): SurfaceKeys['scale'] => readScale(name) ?? readScale(DEFAULT_SCALE) ?? { root: 60, steps: [0, 2, 4, 5, 7, 9, 11] };

const inMidi = (note: number) => (note >= 0 && note <= 127 ? note : undefined);

/** The MIDI note of a pad, counted from the top left; undefined outside of MIDI. */
export function padNote({ scale, chromatic }: Pick<SurfaceKeys, 'scale' | 'chromatic'>, octave: number, column: number, row: number, { rows }: Grid): number | undefined {
	const up = rows - 1 - row;
	return inMidi((chromatic ? scale.root + up * FOURTH + column : degreeToMidi(up * ROW_STEP + column, scale)) + LOWEST + octave * OCTAVE);
}

/** Every note on 8 by 8 pads before a hand shifts the octave. */
export function keysInSight(keys: Pick<SurfaceKeys, 'scale' | 'chromatic'>): number[] {
	const grid = { columns: 8, rows: 8 };
	const notes = Array.from({ length: grid.columns * grid.rows }, (_, i) => padNote(keys, 0, i % grid.columns, Math.floor(i / grid.columns), grid));
	return [...new Set(notes.filter((note) => note !== undefined))].sort((a, b) => a - b);
}

/** The note of a row of the grid of a clip: one note of the scale, or one semitone, over the row below. */
export function rowNote({ scale, chromatic }: Pick<SurfaceKeys, 'scale' | 'chromatic'>, octave: number, row: number, { rows }: Grid): number | undefined {
	const up = rows - 1 - row;
	return inMidi((chromatic ? scale.root + up : degreeToMidi(up, scale)) + LOWEST + octave * OCTAVE);
}

const isRoot = (note: number, { root }: SurfaceKeys['scale']) => (note - root) % OCTAVE === 0;
const inScale = (note: number, { root, steps }: SurfaceKeys['scale']) => steps.some((step) => (note - root - step) % OCTAVE === 0);

/** The roots in the color of the part, the other notes white and low, green under a finger, notes outside the scale dark. */
export function keyLights(keys: SurfaceKeys, octave: number, grid: Grid, held: ReadonlySet<number>): Light[] {
	return everyPad(grid, (column, row) => {
		const note = padNote(keys, octave, column, row, grid);
		if (note === undefined) return undefined;
		if (held.has(note)) return { hex: GREEN };
		if (!inScale(note, keys.scale)) return undefined;
		return isRoot(note, keys.scale) ? { hex: keys.color ?? WHITE } : { hex: WHITE, dim: true };
	});
}

export function everyPad({ columns, rows }: Grid, color: (column: number, row: number) => LightColor): Light[] {
	return Array.from({ length: columns * rows }, (_, i): Light => {
		const [column, row] = [i % columns, Math.floor(i / columns)];
		return { target: { kind: 'pad', column, row }, color: color(column, row) };
	});
}

/** The clip of a melody: a row for each note, the row of a root low, green for the column that plays. `of`: the steps of a note. */
export function gridLights(keys: SurfaceKeys, octave: number, grid: Grid, page: number, position: number | undefined, of: (note: number) => SurfaceSteps | undefined): Light[] {
	const rows = Array.from({ length: grid.rows }, (_, row) => {
		const note = rowNote(keys, octave, row, grid);
		return { note, steps: note === undefined ? undefined : of(note) };
	});
	return everyPad(grid, (column, row) => {
		const { note, steps } = rows[row] ?? {};
		if (note === undefined || !steps || column >= inRow(steps.rate, grid.columns)) return undefined;
		const step = page * inRow(steps.rate, grid.columns) + column;
		if (step >= steps.hits.length) return undefined;
		if (step === playing(steps, position)) return { hex: headColor(steps), ...(steps.hits[step] ? {} : { dim: true }) };
		if (steps.hits[step]) return hitColor(steps, step, keys.color ?? WHITE);
		return isRoot(note, keys.scale) ? { hex: WHITE, dim: true } : undefined;
	});
}

/** The steps in sight over the pads of a Drum Rack. */
export const pageSize = ({ rate }: Pick<SurfaceSteps, 'rate'>, { columns }: Grid): number => STEP_ROWS * inRow(rate, columns);

/** The step under a pad: from the top left, row after row, on page `page` of them. Undefined: none there. */
export function stepAt(steps: SurfaceSteps, column: number, row: number, grid: Grid, page = 0): number | undefined {
	const each = inRow(steps.rate, grid.columns);
	const step = page * pageSize(steps, grid) + row * each + column;
	return grid.rows > STEP_ROWS && row < grid.rows - STEP_ROWS && column < each && step < (steps.hits.length || NEW_STEPS) ? step : undefined;
}

/** The light of a step that is there: low in its color when it is soft. */
function hitColor({ velocity }: SurfaceSteps, step: number, hex: string): LightColor {
	const force = velocity?.[step] ?? 1;
	return force === 0 ? { hex: MUTED } : { hex, ...(force < SOFT ? { dim: true } : {}) };
}

/** `position`: the cycle of the song, while it plays. */
export function stepLights(steps: SurfaceSteps, color: string | undefined, grid: Grid, position: number | undefined, page = 0): Light[] {
	const now = playing(steps, position);
	return everyPad({ columns: grid.columns, rows: Math.max(0, grid.rows - STEP_ROWS) }, (column, row) => {
		const step = stepAt(steps, column, row, grid, page);
		if (step === undefined) return undefined;
		if (step === now) return { hex: headColor(steps) };
		return steps.hits[step] ? hitColor(steps, step, color ?? WHITE) : { hex: WHITE, dim: true };
	});
}

/** The pads of the loop, at the bottom right. */
export function loopLights(steps: SurfaceSteps, color: string | undefined, grid: Grid, position: number | undefined, page: number): Light[] {
	const now = playing(steps, position);
	const shown = { page, size: pageSize(steps, grid), each: loopSteps(steps, grid.columns) };
	return everyPad(grid, (column, row) => {
		const pad = loopPadAt(column, row, grid);
		return pad === undefined ? undefined : loopLight(steps, pad, shown, now, color);
	}).filter(({ target }) => target.kind === 'pad' && loopPadAt(target.column, target.row, grid) !== undefined);
}
