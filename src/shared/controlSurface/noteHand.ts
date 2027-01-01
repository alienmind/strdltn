// The pads under the hand while they play a part and not the Session: the notes of a melody, or a Drum Rack with the steps of
// one of its sounds (notePads.ts, drumPads.ts).
import { drumLights, drumPadAt } from './drumPads.ts';
import type { SurfaceRack } from './controller.ts';
import { keyLights, padNote, stepAt, stepLights } from './notePads.ts';
import type { Light } from './sessionPads.ts';

/** How long the pad of a Drum Rack is white after a hit, in seconds. */
const HIT = 0.12;
const OCTAVES = 3;

interface Grid {
	columns: number;
	rows: number;
}

export class NoteHand {
	/** When each pad of the Drum Rack was hit last. */
	private readonly hits = new Map<number, number>();
	/** The note each pad that is down plays: the octave can change before it is let go. */
	private readonly down = new Map<string, number>();
	private octave = 0;
	private readonly grid: Grid;
	private readonly now: () => number;

	constructor(grid: Grid, now: () => number) {
		this.grid = grid;
		this.now = now;
	}

	/** True: the pad was this hand's. */
	press(rack: SurfaceRack, column: number, row: number): boolean {
		const keys = rack.keys?.();
		if (keys) {
			const note = padNote(keys, this.octave, column, row, this.grid);
			if (note === undefined) return true;
			this.down.set(`${column}/${row}`, note);
			rack.key?.(note, true);
			return true;
		}
		const pads = rack.pads();
		if (!pads) return false;
		const step = pads.steps && stepAt(pads.steps, column, row, this.grid);
		if (step !== undefined) {
			rack.step?.(step);
			return true;
		}
		const at = drumPadAt(column, row, this.grid);
		const pad = at === undefined ? undefined : pads.pads[at];
		if (at === undefined || !pad) return true;
		rack.hit(pad.sound);
		// As in Live, the pad that was played is the one to edit.
		if (rack.devices()?.open) rack.pickPad(pad.sound);
		this.hits.set(at, this.now());
		return true;
	}

	release(rack: SurfaceRack | undefined, column: number, row: number): void {
		const pad = `${column}/${row}`;
		const note = this.down.get(pad);
		this.down.delete(pad);
		if (note !== undefined) rack?.key?.(note, false);
	}

	/** Octave up and down while the pads are notes. */
	shiftOctave(rack: SurfaceRack | undefined, by: number): boolean {
		if (!rack?.keys?.()) return false;
		this.octave = Math.max(-OCTAVES, Math.min(OCTAVES, this.octave + by));
		return true;
	}

	/** The lights of every pad, or undefined while the pads are the Session's. */
	lights(rack: SurfaceRack, position: number | undefined): Light[] | undefined {
		const keys = rack.keys?.();
		if (keys) return keyLights(keys, this.octave, this.grid, new Set(this.down.values()));
		const pads = rack.pads();
		if (!pads) return undefined;
		const now = this.now();
		const drums = drumLights(pads, this.grid, (pad) => now - (this.hits.get(pad) ?? -HIT) < HIT);
		if (!pads.steps) return drums;
		const steps = stepLights(pads.steps, pads.color, this.grid, position);
		return [...steps, ...drums.slice(steps.length)];
	}
}
