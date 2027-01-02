// The pads under the hand while they play a part and not the Session, in the layouts of a Push. Drums: the Drum Rack at the bottom
// left with the steps of one sound over it and its loop beside it (loopPads.ts), 16 velocities in place of the loop (padForce.ts),
// or the Drum Rack on every pad. Melody: its
// notes, its clip as a grid of notes and steps, or 32 notes with the steps of one over them.
import { drumLights, drumPadAt, type SurfacePads } from './drumPads.ts';
import type { SurfaceRack } from './surfaceRack.ts';
import { DOUBLE_TAP, loopPadAt, loopSteps, loopTap } from './loopPads.ts';
import type { HoldKey, LightColor } from './model.ts';
import { everyPad, gridLights, keyLights, loopLights, padNote, pageSize, rowNote, stepAt, stepLights, type SurfaceKeys, type SurfaceSteps } from './notePads.ts';
import { noteName } from '../pianoroll.ts';
import type { Light } from './sessionPads.ts';
import { type HeldStep, StepHold } from './stepHold.ts';
import { PadForce } from './padForce.ts';
import { PadRhythm, rhythmSteps, sixteenths } from './padRhythm.ts';
import type { PadRepeat } from './padRepeat.ts';
import { inRow, STEP_RATES, StepPages } from './stepPages.ts';

/** How long the pad of a Drum Rack is lit after a hit, in seconds. */
const HIT = 0.12;
const OCTAVES = 3;

/** The layouts in their order, as the display names them. */
const DRUM_LAYOUTS = { steps: 'Loop Selector', velocities: '16 Velocities', rhythm: 'Rhythm Generator', pads: '64 Pads' } as const;
const KEY_LAYOUTS = { notes: '64 Notes', grid: 'Melodic Sequencer', steps: 'Sequencer and 32 Notes' } as const;

interface Grid {
	columns: number;
	rows: number;
}

/** The steps in sight, whose they are, and how many at a time. */
interface Seen {
	steps: SurfaceSteps;
	of: string;
	size: number;
	color?: string;
	/** The note they are of; none for a grid, which has one for each row. */
	note?: number;
}

/** A pad that was hit, and how hard. */
export interface PadPress {
	column: number;
	row: number;
	velocity?: number;
}

const NOTHING: ReadonlySet<HoldKey> = new Set();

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
	private lastTap?: { pad: number; at: number };
	/** The sound that Duplicate takes to the next pad. */
	private copied?: string;
	private readonly pages = new StepPages();
	private readonly holding: StepHold;
	readonly force: PadForce;
	readonly repeat: PadRepeat;
	/** The Accent of the other layouts, while the velocities are out. */
	private accentBefore = true;
	private readonly rhythm = new PadRhythm();
	private drumLayout: keyof typeof DRUM_LAYOUTS = 'steps';
	private keyLayout: keyof typeof KEY_LAYOUTS = 'notes';
	private of: 'drums' | 'keys' = 'drums';
	/** The cycle of the song when the lights were asked for last. */
	private position?: number | undefined;
	private readonly grid: Grid;
	private readonly now: () => number;

	constructor(grid: Grid, now: () => number, repeat: PadRepeat) {
		this.grid = grid;
		this.now = now;
		this.holding = new StepHold(now);
		this.force = new PadForce(now);
		this.repeat = repeat;
	}

	/** True: the pad was this hand's. `held`: the buttons that are down with it. */
	press(rack: SurfaceRack, pad: PadPress, held: ReadonlySet<HoldKey> = NOTHING): boolean {
		const { column, row } = pad;
		const keys = rack.keys?.();
		if (keys) {
			this.pressKeys(rack, keys, pad, held);
			return true;
		}
		const pads = rack.pads();
		if (!pads) return false;
		const seen = this.drumSteps(pads);
		const step = seen && this.stepUnder(seen, column, row);
		const loop = seen && loopPadAt(column, row, this.grid);
		if (seen && step !== undefined) this.pressStep(rack, seen.steps, { step }, pad, held);
		else if (loop !== undefined && this.velocities) this.pressVelocity(rack, pads, loop, pad);
		else if (seen && loop !== undefined && this.drumLayout === 'rhythm') this.pressRhythm(rack, seen.steps, loop);
		else if (seen && loop !== undefined) this.pressLoop(rack, seen, loop, held.has('delete'));
		else this.pressDrum(rack, pads, pad, held);
		return true;
	}

	private stepUnder(seen: Seen, column: number, row: number): number | undefined {
		return stepAt(seen.steps, column, row, this.grid, this.pageOf(seen));
	}

	private pressStep(rack: SurfaceRack, { hits }: SurfaceSteps, step: HeldStep, { column, row, velocity }: PadPress, held: ReadonlySet<HoldKey>): void {
		const there = (hits[step.step] ?? 0) > 0;
		if (held.has('mute')) return there ? rack.muteStep?.(step) : undefined;
		this.holding.press(`${column}/${row}`, step, there, this.edits(rack, this.force.ofStep(velocity, this.velocities)));
	}

	private edits(rack: SurfaceRack, velocity = 1) {
		return {
			toggle: ({ step, note }: HeldStep) => (note === undefined ? rack.step?.(step, velocity) : rack.keyStep?.(note, step, velocity)),
			hold: (held: readonly HeldStep[]) => rack.holdStep?.(held) ?? false,
		};
	}

	// ---- a melody

	private pressKeys(rack: SurfaceRack, keys: SurfaceKeys, pad: PadPress, held: ReadonlySet<HoldKey>): void {
		const { column, row } = pad;
		const seen = this.keySteps(rack, keys);
		if (seen && this.keyLayout === 'grid') {
			const note = rowNote(keys, this.octave, row, this.grid);
			const steps = note === undefined ? undefined : rack.keySteps?.(note);
			const step = this.pageOf(seen) * seen.size + column;
			if (note !== undefined && steps && column < seen.size && step < steps.hits.length) this.pressStep(rack, steps, { step, note }, pad, held);
			return;
		}
		const step = seen && this.stepUnder(seen, column, row);
		if (seen && step !== undefined) return this.pressStep(rack, seen.steps, { step, ...(seen.note === undefined ? {} : { note: seen.note }) }, pad, held);
		if (seen && row < this.grid.rows / 2) return;
		const note = padNote(keys, this.octave, column, row, this.grid);
		if (note === undefined) return;
		if (held.has('quantize')) return rack.quantize?.(note);
		this.note = note;
		// With Select the note is picked and not heard.
		if (held.has('select')) return;
		const place = `${column}/${row}`;
		const velocity = this.force.of(pad.velocity);
		this.repeat.press(place, () => {
			// The note before ends where the next one starts.
			if (this.down.has(place)) rack.key?.(note, false);
			this.down.set(place, note);
			rack.key?.(note, true, velocity);
		});
	}

	/** The steps over the keys, or those of the lowest row of a grid: all its rows are as long. */
	private keySteps(rack: SurfaceRack, keys: SurfaceKeys): Seen | undefined {
		if (this.keyLayout === 'notes') return undefined;
		const bottom = this.grid.rows - 1;
		const whole = this.keyLayout === 'grid';
		const note = whole ? rowNote(keys, this.octave, bottom, this.grid) : (this.note ?? padNote(keys, this.octave, 0, bottom, this.grid));
		const steps = note === undefined ? undefined : rack.keySteps?.(note);
		if (!steps || note === undefined) return undefined;
		const own = whole ? { of: keys.part, size: inRow(steps.rate, this.grid.columns) } : { of: `${keys.part}/${note}`, size: pageSize(steps, this.grid), note };
		return { steps, ...own, ...(keys.color ? { color: keys.color } : {}) };
	}

	// ---- drums

	private drumSteps(pads: SurfacePads): Seen | undefined {
		if (!pads.steps || this.drumLayout === 'pads') return undefined;
		return { steps: pads.steps, of: `${pads.part}/${pads.steps.sound}`, size: pageSize(pads.steps, this.grid), ...(pads.color ? { color: pads.color } : {}) };
	}

	private pressLoop(rack: SurfaceRack, { steps, of, size }: Seen, pad: number, cut: boolean): void {
		const now = this.now();
		const again = this.lastTap?.pad === pad && now - this.lastTap.at < DOUBLE_TAP;
		const tap = loopTap(steps, pad, { size, each: loopSteps(steps, this.grid.columns) }, { end: again || this.loop.size > 0, cut });
		this.loop.add(pad);
		this.lastTap = { pad, at: now };
		if (!tap) return;
		if ('length' in tap) rack.setLength?.(tap.length);
		else this.pages.pick(of, tap.page);
	}

	private get velocities(): boolean {
		return this.of === 'drums' && this.drumLayout === 'velocities';
	}

	/** One of the 16 velocities: the sound in hand that hard, and the next steps too. */
	private pressVelocity(rack: SurfaceRack, { steps }: SurfacePads, pad: number, { column, row }: PadPress): void {
		const velocity = this.force.pick(upwards(pad));
		if (steps) this.repeat.press(`${column}/${row}`, () => rack.hit(steps.sound, velocity));
	}

	/** A lane for each column, from the bottom up. */
	private pressRhythm(rack: SurfaceRack, steps: SurfaceSteps, pad: number): void {
		const at = upwards(pad);
		const { rhythm, text } = this.rhythm.press(steps.sound, sixteenths(steps), at % 4, Math.floor(at / 4));
		rack.setRhythm?.(rhythmSteps(rhythm), text);
	}

	/** A pad of the Drum Rack: played, or what the button held with it does to its sound. */
	private pressDrum(rack: SurfaceRack, pads: SurfacePads, { column, row, velocity }: PadPress, held: ReadonlySet<HoldKey>): void {
		const at = drumPadAt(column, row, this.drums(pads));
		const pad = at === undefined ? undefined : pads.pads[at];
		if (at === undefined || !pad) return;
		if (held.has('quantize')) return rack.quantize?.(pad.sound);
		if (held.has('mute')) return rack.changePad(pad.sound, 'mute');
		if (held.has('solo')) return rack.changePad(pad.sound, 'solo');
		if (held.has('delete')) return pad.used ? rack.changePad(pad.sound, 'row') : undefined;
		if (held.has('duplicate')) return this.copy(rack, pad.sound);
		if (held.has('select')) rack.choosePad?.(pad.sound);
		else {
			const force = this.force.of(velocity);
			this.repeat.press(`${column}/${row}`, () => {
				rack.hit(pad.sound, force);
				this.hits.set(at, this.now());
			});
		}
		// As in Live, the pad that was played is the one to edit.
		rack.pickPad(pad.sound);
	}

	/** The first pad gives its steps, the next ones get them, as long as Duplicate is held. */
	private copy(rack: SurfaceRack, sound: string): void {
		if (this.copied === undefined) this.copied = sound;
		else if (this.copied !== sound) rack.copyPad?.(this.copied, sound);
	}

	/** Duplicate was let go. */
	endCopy(): void {
		this.copied = undefined;
	}

	release(rack: SurfaceRack | undefined, column: number, row: number): void {
		const pad = `${column}/${row}`;
		this.repeat.release(pad);
		if (rack) this.holding.release(pad, this.edits(rack));
		const loop = loopPadAt(column, row, this.grid);
		if (loop !== undefined) this.loop.delete(loop);
		const note = this.down.get(pad);
		this.down.delete(pad);
		if (note !== undefined) rack?.key?.(note, false);
	}

	/** The layout of the drums. Without steps the pads are those of a click on the Drum Rack, which stay in their corner. */
	private drums({ steps }: SurfacePads) {
		return { ...this.grid, whole: this.drumLayout === 'pads' && !!steps };
	}

	private pageOf({ of, steps, size }: Seen): number {
		return this.pages.at(of, steps, size, this.position);
	}

	private seen(rack: SurfaceRack): Seen | undefined {
		const keys = rack.keys?.();
		if (keys) return this.keySteps(rack, keys);
		const pads = rack.pads();
		return pads && this.drumSteps(pads);
	}

	/** Octave up and down while the pads are notes. */
	shiftOctave(rack: SurfaceRack | undefined, by: number): boolean {
		if (!rack?.keys?.()) return false;
		this.octave = Math.max(-OCTAVES, Math.min(OCTAVES, this.octave + by));
		return true;
	}

	/** The next or the previous steps. False: they are all in sight, or there are none. */
	turnPage(rack: SurfaceRack | undefined, by: number): boolean {
		const seen = rack && this.seen(rack);
		if (!seen || this.pages.count(seen.steps, seen.size) < 2) return false;
		const now = this.pageOf(seen);
		const at = Math.max(0, Math.min(this.pages.count(seen.steps, seen.size) - 1, now + by));
		if (at !== now) this.pages.pick(seen.of, at);
		return true;
	}

	/** The steps a cycle of what is in sight, for the buttons beside the pads. Undefined: they are not the hand's. */
	rate(rack: SurfaceRack): number | undefined {
		return rack.notes && this.grid.rows >= STEP_RATES.length ? this.seen(rack)?.steps.rate : undefined;
	}

	/** The next layout. False: the pads are the Session's, or there is no room for steps. */
	changeLayout(rack: SurfaceRack | undefined): boolean {
		if (this.grid.rows < 8) return false;
		if (rack?.keys?.()) this.keyLayout = after(KEY_LAYOUTS, this.keyLayout);
		else if (rack?.pads()?.steps) this.nextDrumLayout();
		else return false;
		return true;
	}

	/** The velocity pads count, so Accent is off while they are out. */
	private nextDrumLayout(): void {
		if (this.velocities) this.force.accent = this.accentBefore;
		this.drumLayout = after(DRUM_LAYOUTS, this.drumLayout);
		if (!this.velocities) return;
		this.accentBefore = this.force.accent;
		this.force.accent = false;
	}

	get layoutName(): string {
		return this.of === 'keys' ? KEY_LAYOUTS[this.keyLayout] : DRUM_LAYOUTS[this.drumLayout];
	}

	/** The notes on the pads, from the lowest to the highest. */
	range(rack: SurfaceRack): string | undefined {
		const keys = rack.keys?.();
		if (!keys) return undefined;
		const top = this.keySteps(rack, keys) ? this.grid.rows / 2 : 0;
		const [low, high] = this.keyLayout === 'grid' ? [this.grid.rows - 1, 0].map((row) => rowNote(keys, this.octave, row, this.grid)) : [padNote(keys, this.octave, 0, this.grid.rows - 1, this.grid), padNote(keys, this.octave, this.grid.columns - 1, top, this.grid)];
		return low === undefined || high === undefined ? undefined : `Play ${noteName(low).toUpperCase()} to ${noteName(high).toUpperCase()}`;
	}

	/** The pads in front are in another layout than their first. */
	get changed(): boolean {
		return this.of === 'keys' ? this.keyLayout !== 'notes' : this.drumLayout !== 'steps';
	}

	/** The lights of every pad, or undefined while the pads are the Session's. */
	lights(rack: SurfaceRack, position: number | undefined): Light[] | undefined {
		const keys = rack.keys?.();
		const pads = keys ? undefined : rack.pads();
		if (!keys && !pads) return undefined;
		this.of = keys ? 'keys' : 'drums';
		this.position = position;
		if (pads) return this.drumLights(pads, position);
		return keys && this.melodyLights(rack, keys, position);
	}

	private melodyLights(rack: SurfaceRack, keys: SurfaceKeys, position: number | undefined): Light[] {
		const seen = this.keySteps(rack, keys);
		if (seen && this.keyLayout === 'grid') return gridLights(keys, this.octave, this.grid, this.pageOf(seen), position, (note) => rack.keySteps?.(note));
		const own = keyLights(keys, this.octave, this.grid, new Set(this.down.values()));
		if (!seen) return own;
		const steps = stepLights(seen.steps, seen.color, this.grid, position, this.pageOf(seen));
		const picked = (light: Light): Light => (light.target.kind === 'pad' && !this.down.size && padNote(keys, this.octave, light.target.column, light.target.row, this.grid) === seen.note ? { ...light, color: { hex: '#ffffff' } } : light);
		return [...steps, ...own.slice(steps.length).map(picked)];
	}

	private drumLights(pads: SurfacePads, position: number | undefined): Light[] {
		const now = this.now();
		const own = drumLights(pads, this.drums(pads), (pad) => now - (this.hits.get(pad) ?? -HIT) < HIT, position);
		const seen = this.drumSteps(pads);
		if (!seen) return own;
		const page = this.pageOf(seen);
		const steps = stepLights(seen.steps, seen.color, this.grid, position, page);
		const loop = this.velocities ? this.velocityLights(seen.color) : this.drumLayout === 'rhythm' ? this.rhythmLights(seen) : loopLights(seen.steps, seen.color, this.grid, position, page);
		const free = ({ target }: Light) => target.kind !== 'pad' || loopPadAt(target.column, target.row, this.grid) === undefined;
		return [...steps, ...own.slice(steps.length).filter(free), ...loop];
	}

	private velocityLights(color: string | undefined): Light[] {
		return this.cornerLights((pad) => this.force.light(pad, color));
	}

	private rhythmLights({ steps, color }: Seen): Light[] {
		const now = this.rhythm.now(steps.sound, sixteenths(steps));
		return this.cornerLights((pad) => this.rhythm.light(now, pad % 4, Math.floor(pad / 4), color ?? '#ffffff'));
	}

	/** The 16 pads at the bottom right, counted from the bottom. */
	private cornerLights(light: (pad: number) => LightColor): Light[] {
		return everyPad(this.grid, (column, row) => light(upwards(loopPadAt(column, row, this.grid) ?? 0))).filter(({ target }) => target.kind === 'pad' && loopPadAt(target.column, target.row, this.grid) !== undefined);
	}
}

/** A pad at the bottom right counted from its bottom row, as the velocities go: the loop counts from the top. */
const upwards = (pad: number): number => (3 - Math.floor(pad / 4)) * 4 + (pad % 4);

function after<Layout extends string>(layouts: Record<Layout, string>, now: Layout): Layout {
	const all = Object.keys(layouts) as Layout[];
	return all[(all.indexOf(now) + 1) % all.length] ?? now;
}
