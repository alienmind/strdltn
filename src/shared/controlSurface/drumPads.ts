// The pads of a control surface as the pads of a Drum Rack. As in the card and in Live, the first sound is at the bottom
// left and a row has four: a surface with four rows or more gives its bottom left corner, one with two rows gives its
// left half to the first eight sounds and its right half to the others.
import { type DrumPart, padInUse, PADS, padSounds } from '../rack/drums.ts';
import type { SurfaceSteps } from './notePads.ts';
import type { Light } from './sessionPads.ts';

const ROW = 4;

export interface SurfacePads {
	/** The part that plays them. */
	part: string;
	color?: string;
	/** By pad, from the bottom left of the card; `used`: the Sequence has a row for it. */
	pads: { sound: string; used: boolean }[];
	/** In Note mode: the steps of the sound that was played last. */
	steps?: SurfaceSteps;
}

export function surfacePads(part: string, drums: DrumPart, color?: string): SurfacePads {
	return { part, ...(color ? { color } : {}), pads: padSounds(drums).map((sound) => ({ sound, used: padInUse(drums.drumRack.sounds, sound) })) };
}

interface Grid {
	columns: number;
	rows: number;
}

/** `whole`: the Drum Rack has every pad of a big surface, four of them for each sound. */
export interface DrumGrid extends Grid {
	whole?: boolean;
}

/** The pad of the Drum Rack under a pad of the surface, counted from its top left. Undefined: none. */
export function drumPadAt(column: number, row: number, { columns, rows, whole }: DrumGrid): number | undefined {
	if (whole) return Math.floor(((rows - 1 - row) * ROW) / rows) * ROW + Math.floor((column * ROW) / columns);
	const high = Math.min(ROW, rows);
	const up = rows - 1 - row;
	const block = Math.floor(column / ROW);
	const pad = block * high * ROW + up * ROW + (column % ROW);
	return up < high && pad < PADS ? pad : undefined;
}

const WHITE = '#ffffff';

/** The lights of every pad: the sounds in the Sequence bright, the others of the machine low, white while one is hit. */
export function drumLights({ pads, color = WHITE }: SurfacePads, grid: DrumGrid, hit: (pad: number) => boolean): Light[] {
	const lights: Light[] = [];
	for (let row = 0; row < grid.rows; row++) {
		for (let column = 0; column < grid.columns; column++) {
			const at = drumPadAt(column, row, grid);
			const pad = at === undefined ? undefined : pads[at];
			const light = !pad ? undefined : hit(at!) ? { hex: WHITE } : { hex: color, ...(pad.used ? {} : { dim: true }) };
			lights.push({ target: { kind: 'pad', column, row }, color: light });
		}
	}
	return lights;
}
