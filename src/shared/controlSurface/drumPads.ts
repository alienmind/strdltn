// The pads of a control surface as the pads of a Drum Rack. As in the card and in Live, the first sound is at the bottom
// left and a row has four: a surface with four rows or more gives its bottom left corner, one with two rows gives its
// left half to the first eight sounds and its right half to the others.
import { type DrumPart, padInUse, PADS, padSounds } from '../rack/drums.ts';
import type { LightColor } from './model.ts';
import type { SurfaceSteps } from './notePads.ts';
import type { Light } from './sessionPads.ts';
import { playing } from './stepPages.ts';

const ROW = 4;

export interface SurfacePad {
	sound: string;
	/** The Sequence has a row for it. */
	used: boolean;
	muted?: boolean;
	soloed?: boolean;
	/** The steps of its row, for its light while the song plays. */
	row?: SurfaceSteps;
}

export interface SurfacePads {
	/** The part that plays them. */
	part: string;
	color?: string;
	/** By pad, from the bottom left of the card. */
	pads: SurfacePad[];
	/** In Note mode: the steps of the sound that was picked last. */
	steps?: SurfaceSteps;
}

/** `from`: the cycle the clip was launched at by hand. */
export function surfacePads(part: string, { drumRack, sequence }: DrumPart & { sequence: Pick<DrumPart['sequence'], 'rows' | 'steps'> }, color?: string, from?: number): SurfacePads {
	return {
		part,
		...(color ? { color } : {}),
		pads: padSounds({ drumRack }).map((sound): SurfacePad => {
			const row = sequence.rows.find((one) => padInUse([one.sound], sound));
			if (!row) return { sound, used: padInUse(drumRack.sounds, sound) };
			const steps = { sound, hits: row.hits, ...(row.velocity ? { velocity: row.velocity } : {}), rate: row.rate ?? sequence.steps, ...(from === undefined ? {} : { from }) };
			return { sound, used: true, row: steps, ...(row.muted ? { muted: true } : {}), ...(row.soloed ? { soloed: true } : {}) };
		}),
	};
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
const GREEN = '#00ff00';
const BLUE = '#3663fc';

/**
 * The light of one pad. Green when it sounds, by a hand or in the song, white when its steps are in sight, blue when it is
 * alone, white and low when it is silent; else the color of the part, low for a sound with no row.
 */
function padLight({ sound, used, muted, soloed, row }: SurfacePad, { color = WHITE, steps }: SurfacePads, hit: boolean, position: number | undefined): LightColor {
	const now = row && !muted ? playing(row, position) : -1;
	if (hit || (now >= 0 && (row?.hits[now] ?? 0) > 0)) return { hex: GREEN };
	if (steps?.sound === sound) return { hex: WHITE };
	if (soloed) return { hex: BLUE };
	if (muted) return { hex: WHITE, dim: true };
	return { hex: color, ...(used ? {} : { dim: true }) };
}

/** The lights of every pad. `hit`: a hand played it a moment ago. */
export function drumLights(shown: SurfacePads, grid: DrumGrid, hit: (pad: number) => boolean, position?: number): Light[] {
	const lights: Light[] = [];
	for (let row = 0; row < grid.rows; row++) {
		for (let column = 0; column < grid.columns; column++) {
			const at = drumPadAt(column, row, grid);
			const pad = at === undefined ? undefined : shown.pads[at];
			lights.push({ target: { kind: 'pad', column, row }, color: pad && at !== undefined ? padLight(pad, shown, hit(at), position) : undefined });
		}
	}
	return lights;
}
