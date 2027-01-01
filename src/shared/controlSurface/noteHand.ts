// The pads under the hand while they play a part and not the Session: the notes of a melody, or a Drum Rack, with the steps of
// one note or sound over them (notePads.ts, drumPads.ts) and the loop of a sound beside them (loopPads.ts).
import { drumLights, drumPadAt, type SurfacePads } from './drumPads.ts';
import type { SurfaceRack } from './controller.ts';
import { loopPadAt, loopTap, stepPages } from './loopPads.ts';
import { keyLights, loopLights, padNote, stepAt, stepLights, type SurfaceKeys, type SurfaceSteps } from './notePads.ts';
import type { Light } from './sessionPads.ts';

/** How long the pad of a Drum Rack is white after a hit, in seconds. */
const HIT = 0.12;
const OCTAVES = 3;

interface Grid {
	columns: number;
	rows: number;
}

/** The steps over the pads, whose they are, and what a press of one does. */
interface Seen {
	steps: SurfaceSteps;
	of: string;
	color?: string;
	toggle(step: number): void;
}

export class NoteHand {
	/** When each pad of the Drum Rack was hit last. */
	private readonly hits = new Map<number, number>();
	/** The note each pad that is down plays: the octave can change before it is let go. */
	private readonly down = new Map<string, number>();
	private octave = 0;
	/** The note played last: its steps are over the keys. */
	private note?: number;
	/** The pads of the loop that are down. */
	private readonly loop = new Set<number>();
	/** The steps in sight, for the sound or note they are of. */
	private page = { of: '', at: 0 };
	/** The second layout: drums on every pad, and a melody with steps over its keys. */
	private second = { drums: false, keys: false };
	private of: 'drums' | 'keys' = 'drums';
	private readonly grid: Grid;
	private readonly now: () => number;

	constructor(grid: Grid, now: () => number) {
		this.grid = grid;
		this.now = now;
	}

	/** True: the pad was this hand's. `cut`: Delete is held. */
	press(rack: SurfaceRack, column: number, row: number, cut = false): boolean {
		const keys = rack.keys?.();
		const pads = keys ? undefined : rack.pads();
		if (!keys && !pads) return false;
		const seen = this.seen(rack, keys, pads);
		const step = seen && stepAt(seen.steps, column, row, this.grid, this.pageOf(seen));
		const loop = seen && pads && loopPadAt(column, row, this.grid);
		if (seen && step !== undefined) seen.toggle(step);
		else if (seen && loop !== undefined) this.pressLoop(rack, seen, loop, cut);
		else if (keys && !(seen && row < this.grid.rows / 2)) this.play(rack, keys, column, row);
		else if (pads) this.hit(rack, pads, column, row);
		return true;
	}

	private seen(rack: SurfaceRack, keys: SurfaceKeys | undefined, pads: SurfacePads | undefined): Seen | undefined {
		if (keys) {
			const note = this.note ?? padNote(keys, this.octave, 0, this.grid.rows - 1, this.grid);
			const steps = this.second.keys && note !== undefined ? rack.keySteps?.(note) : undefined;
			return steps && note !== undefined ? { steps, of: `${keys.part}/${note}`, ...(keys.color ? { color: keys.color } : {}), toggle: (step) => rack.keyStep?.(note, step) } : undefined;
		}
		if (!pads?.steps || this.second.drums) return undefined;
		return { steps: pads.steps, of: `${pads.part}/${pads.steps.sound}`, ...(pads.color ? { color: pads.color } : {}), toggle: (step) => rack.step?.(step) };
	}

	private play(rack: SurfaceRack, keys: SurfaceKeys, column: number, row: number): void {
		const note = padNote(keys, this.octave, column, row, this.grid);
		if (note === undefined) return;
		this.down.set(`${column}/${row}`, note);
		this.note = note;
		rack.key?.(note, true);
	}

	private pressLoop(rack: SurfaceRack, { steps, of }: Seen, pad: number, cut: boolean): void {
		const tap = loopTap(steps, pad, { other: this.loop.size > 0, cut });
		this.loop.add(pad);
		if ('length' in tap) rack.setLength?.(tap.length);
		else this.page = { of, at: tap.page };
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

	release(rack: SurfaceRack | undefined, column: number, row: number): void {
		const loop = loopPadAt(column, row, this.grid);
		if (loop !== undefined) this.loop.delete(loop);
		const pad = `${column}/${row}`;
		const note = this.down.get(pad);
		this.down.delete(pad);
		if (note !== undefined) rack?.key?.(note, false);
	}

	/** The layout of the drums. Without steps the pads are those of a click on the Drum Rack, which stay in their corner. */
	private drums({ steps }: SurfacePads) {
		return { ...this.grid, whole: this.second.drums && !!steps };
	}

	private pageOf({ of, steps }: Seen): number {
		return this.page.of === of ? Math.min(this.page.at, stepPages(steps) - 1) : 0;
	}

	/** Octave up and down while the pads are notes. */
	shiftOctave(rack: SurfaceRack | undefined, by: number): boolean {
		if (!rack?.keys?.()) return false;
		this.octave = Math.max(-OCTAVES, Math.min(OCTAVES, this.octave + by));
		return true;
	}

	/** The next or the previous steps. False: they are all in sight, or there are none. */
	turnPage(rack: SurfaceRack | undefined, by: number): boolean {
		const keys = rack?.keys?.();
		const seen = rack && this.seen(rack, keys, keys ? undefined : rack.pads());
		if (!seen || stepPages(seen.steps) < 2) return false;
		this.page = { of: seen.of, at: Math.max(0, Math.min(stepPages(seen.steps) - 1, this.pageOf(seen) + by)) };
		return true;
	}

	/** The drums on every pad, a melody with steps, and back. False: the pads are the Session's, or there is no room for steps. */
	changeLayout(rack: SurfaceRack | undefined): boolean {
		if (this.grid.rows < 8) return false;
		if (rack?.keys?.()) this.second.keys = !this.second.keys;
		else if (rack?.pads()?.steps) this.second.drums = !this.second.drums;
		else return false;
		return true;
	}

	/** The pads in front are in their second layout. */
	get changed(): boolean {
		return this.second[this.of];
	}

	/** The lights of every pad, or undefined while the pads are the Session's. */
	lights(rack: SurfaceRack, position: number | undefined): Light[] | undefined {
		const keys = rack.keys?.();
		const pads = keys ? undefined : rack.pads();
		if (!keys && !pads) return undefined;
		this.of = keys ? 'keys' : 'drums';
		const now = this.now();
		const own = keys ? keyLights(keys, this.octave, this.grid, new Set(this.down.values())) : drumLights(pads!, this.drums(pads!), (pad) => now - (this.hits.get(pad) ?? -HIT) < HIT);
		const seen = this.seen(rack, keys, pads);
		if (!seen) return own;
		const page = this.pageOf(seen);
		const steps = stepLights(seen.steps, seen.color, this.grid, position, page);
		const loop = pads ? loopLights(seen.steps, seen.color, this.grid, position, page) : [];
		const free = ({ target }: Light) => !loop.length || target.kind !== 'pad' || loopPadAt(target.column, target.row, this.grid) === undefined;
		return [...steps, ...own.slice(steps.length).filter(free), ...loop];
	}
}
