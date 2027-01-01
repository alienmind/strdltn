// The pads under the hand while they play a part and not the Session: the notes of a melody, or a Drum Rack with the steps of
// one of its sounds (notePads.ts, drumPads.ts).
import { drumLights, drumPadAt, type SurfacePads } from './drumPads.ts';
import type { SurfaceRack } from './controller.ts';
import { loopPadAt, loopTap, stepPages } from './loopPads.ts';
import { keyLights, loopLights, padNote, stepAt, stepLights, type SurfaceSteps } from './notePads.ts';
import type { Light } from './sessionPads.ts';

/** How long the pad of a Drum Rack is white after a hit, in seconds. */
const HIT = 0.12;
const OCTAVES = 3;

interface Grid {
	columns: number;
	rows: number;
}

const placeOf = ({ part }: SurfacePads, { sound }: SurfaceSteps) => `${part}/${sound}`;

export class NoteHand {
	/** When each pad of the Drum Rack was hit last. */
	private readonly hits = new Map<number, number>();
	/** The note each pad that is down plays: the octave can change before it is let go. */
	private readonly down = new Map<string, number>();
	private octave = 0;
	/** The pads of the loop that are down. */
	private readonly loop = new Set<number>();
	/** The steps in sight, for the sound they are of. */
	private page = { of: '', at: 0 };
	/** The drums have every pad, and no steps. */
	private whole = false;
	private readonly grid: Grid;
	private readonly now: () => number;

	constructor(grid: Grid, now: () => number) {
		this.grid = grid;
		this.now = now;
	}

	/** True: the pad was this hand's. `cut`: Delete is held. */
	press(rack: SurfaceRack, column: number, row: number, cut = false): boolean {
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
		const steps = this.whole ? undefined : pads.steps;
		const step = steps && stepAt(steps, column, row, this.grid, this.pageOf(pads, steps));
		if (step !== undefined) {
			rack.step?.(step);
			return true;
		}
		const loop = loopPadAt(column, row, this.grid);
		if (steps && loop !== undefined) {
			this.pressLoop(rack, pads, steps, loop, cut);
			return true;
		}
		this.hit(rack, pads, column, row);
		return true;
	}

	private pressLoop(rack: SurfaceRack, pads: SurfacePads, steps: SurfaceSteps, pad: number, cut: boolean): void {
		const tap = loopTap(steps, pad, { other: this.loop.size > 0, cut });
		this.loop.add(pad);
		if ('length' in tap) rack.setLength?.(tap.length);
		else this.page = { of: placeOf(pads, steps), at: tap.page };
	}

	private hit(rack: SurfaceRack, pads: SurfacePads, column: number, row: number): void {
		const at = drumPadAt(column, row, this.drums(pads));
		const pad = at === undefined ? undefined : pads.pads[at];
		if (at === undefined || !pad) return;
		rack.hit(pad.sound);
		// As in Live, the pad that was played is the one to edit.
		if (rack.devices()?.open) rack.pickPad(pad.sound);
		this.hits.set(at, this.now());
	}

	/** The layout of the drums. Without steps the pads are those of a click on the Drum Rack, which stay in their corner. */
	private drums({ steps }: SurfacePads) {
		return { ...this.grid, whole: this.whole && !!steps };
	}

	private pageOf(pads: SurfacePads, steps: SurfaceSteps): number {
		return this.page.of === placeOf(pads, steps) ? Math.min(this.page.at, stepPages(steps) - 1) : 0;
	}

	/** The next or the previous steps. False: they are all in sight, or there are none. */
	turnPage(rack: SurfaceRack | undefined, by: number): boolean {
		const pads = rack?.pads();
		if (!pads?.steps || this.whole || stepPages(pads.steps) < 2) return false;
		const at = Math.max(0, Math.min(stepPages(pads.steps) - 1, this.pageOf(pads, pads.steps) + by));
		this.page = { of: placeOf(pads, pads.steps), at };
		return true;
	}

	/** The drums on every pad, or with the steps again. False: the pads are no drums. */
	changeLayout(rack: SurfaceRack | undefined): boolean {
		if (!rack?.pads()?.steps) return false;
		this.whole = !this.whole;
		return true;
	}

	/** The pads are not as they come. */
	get changed(): boolean {
		return this.whole;
	}

	release(rack: SurfaceRack | undefined, column: number, row: number): void {
		const loop = loopPadAt(column, row, this.grid);
		if (loop !== undefined) this.loop.delete(loop);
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
		const drums = drumLights(pads, this.drums(pads), (pad) => now - (this.hits.get(pad) ?? -HIT) < HIT);
		if (!pads.steps || this.whole) return drums;
		const page = this.pageOf(pads, pads.steps);
		const steps = stepLights(pads.steps, pads.color, this.grid, position, page);
		const loop = loopLights(pads.steps, pads.color, this.grid, position, page);
		return [...steps, ...drums.slice(steps.length).filter(({ target }) => target.kind !== 'pad' || loopPadAt(target.column, target.row, this.grid) === undefined), ...loop];
	}
}
