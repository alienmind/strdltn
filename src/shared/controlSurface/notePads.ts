// The pads of a surface in Note mode. A melody part has its notes on them, in the scale of the song, each row three notes of the
// scale above the one below, as Live lays them out: a triad is always the same shape. A drum part has its Drum Rack in
// the bottom left corner (drumPads.ts) and, on a surface with eight rows, the steps of the picked sound above it.
import { degreeToMidi, readScale } from '../pianoroll.ts';
import type { LightColor } from './model.ts';
import { loopLight, loopPadAt, NEW_STEPS, PAGE_STEPS } from './loopPads.ts';
import type { Light } from './sessionPads.ts';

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

/** The steps of one sound of a drum part. */
export interface SurfaceSteps {
	sound: string;
	/** By step; empty: the part has no row for the sound yet. */
	hits: readonly number[];
	/** Steps of a cycle. */
	rate: number;
	/** The song's cycle they start from: of a clip launched by hand, the one it landed on. */
	from?: number;
}

const ROW_STEP = 3;
/** Semitones. */
const FOURTH = 5;
const OCTAVE = 12;
/** The bottom left pad is the root an octave under the one the scale is named with (C2 for C). */
const LOWEST = -OCTAVE;
/** The rows over the Drum Rack. */
const STEP_ROWS = 4;

const WHITE = '#ffffff';
const GREEN = '#00ff00';

export const DEFAULT_SCALE = 'C:major';

/** The scale the pads play: the song's, or C major when it has none that can be read. */
export const surfaceScale = (name: string | undefined): SurfaceKeys['scale'] => readScale(name) ?? readScale(DEFAULT_SCALE) ?? { root: 60, steps: [0, 2, 4, 5, 7, 9, 11] };

/** The MIDI note of a pad, counted from the top left; undefined outside of MIDI. */
export function padNote({ scale, chromatic }: Pick<SurfaceKeys, 'scale' | 'chromatic'>, octave: number, column: number, row: number, { rows }: Grid): number | undefined {
	const up = rows - 1 - row;
	const note = (chromatic ? scale.root + up * FOURTH + column : degreeToMidi(up * ROW_STEP + column, scale)) + LOWEST + octave * OCTAVE;
	return note >= 0 && note <= 127 ? note : undefined;
}

const inScale = (note: number, { root, steps }: SurfaceKeys['scale']) => steps.some((step) => (note - root - step) % OCTAVE === 0);

/** The roots in the color of the part, the other notes white and low, green under a finger, notes outside the scale dark. */
export function keyLights(keys: SurfaceKeys, octave: number, grid: Grid, held: ReadonlySet<number>): Light[] {
	return everyPad(grid, (column, row) => {
		const note = padNote(keys, octave, column, row, grid);
		if (note === undefined) return undefined;
		if (held.has(note)) return { hex: GREEN };
		if (!inScale(note, keys.scale)) return undefined;
		return (note - keys.scale.root) % OCTAVE === 0 ? { hex: keys.color ?? WHITE } : { hex: WHITE, dim: true };
	});
}

function everyPad({ columns, rows }: Grid, color: (column: number, row: number) => LightColor): Light[] {
	return Array.from({ length: columns * rows }, (_, i): Light => {
		const [column, row] = [i % columns, Math.floor(i / columns)];
		return { target: { kind: 'pad', column, row }, color: color(column, row) };
	});
}

/** The step under a pad: from the top left, row after row, on page `page` of them. Undefined: none there. */
export function stepAt({ hits }: SurfaceSteps, column: number, row: number, { columns, rows }: Grid, page = 0): number | undefined {
	const step = page * PAGE_STEPS + row * columns + column;
	return rows > STEP_ROWS && row < rows - STEP_ROWS && step < (hits.length || NEW_STEPS) ? step : undefined;
}

/** The step that plays at cycle `position` of the song; -1: none. */
const playing = ({ hits, rate, from = 0 }: SurfaceSteps, position: number | undefined) => (position === undefined || !hits.length || position < from ? -1 : Math.floor((position - from) * rate) % hits.length);

/** `position`: the cycle of the song, while it plays. */
export function stepLights(steps: SurfaceSteps, color: string | undefined, grid: Grid, position: number | undefined, page = 0): Light[] {
	const now = playing(steps, position);
	return everyPad({ columns: grid.columns, rows: Math.max(0, grid.rows - STEP_ROWS) }, (column, row) => {
		const step = stepAt(steps, column, row, grid, page);
		if (step === undefined) return undefined;
		if (step === now) return { hex: GREEN };
		return steps.hits[step] ? { hex: color ?? WHITE } : { hex: WHITE, dim: true };
	});
}

/** The pads of the loop, at the bottom right. */
export function loopLights(steps: SurfaceSteps, color: string | undefined, grid: Grid, position: number | undefined, page: number): Light[] {
	const now = playing(steps, position);
	return everyPad(grid, (column, row) => {
		const pad = loopPadAt(column, row, grid);
		return pad === undefined ? undefined : loopLight(steps, pad, page, now, color);
	}).filter(({ target }) => target.kind === 'pad' && loopPadAt(target.column, target.row, grid) !== undefined);
}
