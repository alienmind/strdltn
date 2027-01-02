// The Drum Rack of a part under the pads of a control surface: the steps of the sound in hand, its loop, and what the pads do
// with Mute, Solo, Delete and Duplicate. Everything is one change of the Sequence (src/shared/rack/drums.ts), made on the code
// as it is when its turn comes, so fast hands lose nothing to a card that is a moment behind.
import { padInUse, type RowEdit, type RowRhythm, type SequenceChange } from '../shared/rack/drums';
import type { RackView } from '../shared/devices';
import type { PlayedHit } from '../shared/rack/playedHits';
import { type Cells, cellsOf } from '../shared/rack/gridRows';
import type { SurfacePads } from '../shared/controlSurface/drumPads';
import { padChange } from '../shared/controlSurface/drumRows';
import type { SurfaceSteps } from '../shared/controlSurface/notePads';
import type { Turned } from '../shared/controlSurface/stepControls';
import { MAX_LENGTH } from '../shared/stepRows';
import type { Parts } from './parts';
import type { SurfaceClips } from './surfaceClips';
import type { SurfaceMessages } from './surfaceMessages';

const rowOf = ({ drums }: RackView, sound: string) => drums?.sequence.rows.find((one) => padInUse([one.sound], sound));

export class SurfaceDrums {
	/** The sound in hand: its steps are over the Drum Rack. */
	private inHand?: { part: string; sound: string };
	private changing: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly p: Pick<Parts, 'mixer' | 'rack'>,
		private readonly clips: SurfaceClips,
		private readonly messages: SurfaceMessages,
	) {}

	choose({ name }: RackView, sound: string): void {
		this.inHand = { part: name, sound };
	}

	/** Until a sound is chosen: the first one that has a row. `grid`: the steps a cycle they are shown in. */
	steps(rack: RackView, { pads }: SurfacePads, grid: number | undefined): SurfaceSteps | undefined {
		const { drums, name } = rack;
		const sound = this.inHand?.part === name ? this.inHand.sound : (pads.find(({ used }) => used) ?? pads[0])?.sound;
		if (!drums?.sequence.editable || sound === undefined) return undefined;
		const row = rowOf(rack, sound);
		const from = this.from(rack);
		const cells: Cells & { rate: number } = row ? cellsOf(row, drums.sequence.steps, grid) : { hits: grid === undefined ? [] : new Array<number>(grid).fill(0), rate: grid ?? drums.sequence.steps };
		return { sound, ...cells, ...(from === undefined ? {} : { from }) };
	}

	/** The cycle the clip of the part was launched at by hand. */
	from({ chain }: RackView): number | undefined {
		const song = this.p.mixer.front();
		return song && this.clips.launched(song, chain)?.from;
	}

	/** A sound with no row yet gets one with its first step. */
	step(rack: RackView, { sound, hits, rate }: SurfaceSteps, step: number, velocity: number): void {
		const song = this.p.mixer.front();
		const steps = rack.drums?.sequence.steps ?? rate;
		// Full velocity is what a step has with none written.
		const soft = hits[step] || velocity === 1 ? {} : { velocity };
		this.edit(rack, sound, { step, ...soft, ...this.grid(rack, sound, rate) }, (song && this.clips.rowLength(song, rack)) ?? steps);
	}

	turnSteps(rack: RackView, { sound, rate }: SurfaceSteps, [step, ...also]: number[], turned: Turned): void {
		const [chance, velocity] = [turned.get('chance'), turned.get('velocity')];
		if (step === undefined || (chance === undefined && velocity === undefined)) return;
		this.edit(rack, sound, { step, ...(also.length ? { also } : {}), ...(chance === undefined ? {} : { chance }), ...(velocity === undefined ? {} : { velocity }), ...this.grid(rack, sound, rate) });
	}

	/** The steps are counted in `rate` when that is not the row's own. */
	private grid(rack: RackView, sound: string, rate: number): { grid?: number } {
		const own = rowOf(rack, sound)?.rate ?? rack.drums?.sequence.steps;
		return rate === own ? {} : { grid: rate };
	}

	setRhythm(rack: RackView, { sound }: SurfaceSteps, rhythm: RowRhythm): void {
		this.edit(rack, sound, { rhythm }, rack.drums?.sequence.steps);
	}

	setLength(rack: RackView, { sound, hits, rate }: SurfaceSteps, length: number): void {
		if (!hits.some((hit) => hit > 0)) return this.messages.say(`put a step for ${sound} first, then set how long its loop is`, 4000);
		this.edit(rack, sound, { length, ...this.grid(rack, sound, rate) });
	}

	changePad(rack: RackView, sound: string, what: 'row' | 'mute' | 'solo'): void {
		if (what === 'solo') return rowOf(rack, sound) ? this.edit(rack, sound, { solo: true }) : undefined;
		const change = rack.drums && padChange(rack.drums, sound, what);
		if (change) this.change(rack, change);
	}

	copyPad(rack: RackView, from: string, to: string): void {
		if (!rowOf(rack, from)) return this.messages.say(`${from} has no steps to copy`, 3000);
		this.edit(rack, from, { copyTo: to });
	}

	vary(rack: RackView, sound: string, variation: number): void {
		if (!rowOf(rack, sound)) return this.messages.say(`put a step for ${sound} first, then choose another sample of it`, 4000);
		this.edit(rack, sound, { variation });
	}

	/** Every row twice as long, its steps once more. */
	double(rack: RackView): void {
		const rows = rack.drums?.sequence.rows.filter(({ hits }) => hits.some((hit) => hit > 0)) ?? [];
		const [first] = rows;
		if (!first) return this.messages.say('the clip has no steps yet to double', 3000);
		if (rows.some(({ hits }) => hits.length * 2 > MAX_LENGTH)) return this.messages.say(`not doubled: a row has at most ${MAX_LENGTH} steps`, 4000);
		this.edit(rack, first.sound, { double: true });
	}

	/** The sounds stay on their pads. */
	empty(rack: RackView): void {
		this.change(rack, { empty: true });
	}

	/** What a hand played over the clip. */
	play(rack: RackView, hits: PlayedHit[], grid: number): void {
		const song = this.p.mixer.front();
		const fresh = song && this.clips.rowLength(song, rack);
		this.change(rack, { hits, grid, ...(fresh === undefined ? {} : { fresh }) });
	}

	/** Every row, or that of one sound, on the nearest steps. */
	quantize(rack: RackView, { to, swing, only }: { to: number; swing: number; only?: string | undefined }): void {
		this.change(rack, { quantize: to, swing, ...(only === undefined ? {} : { only }) });
	}

	private edit(rack: RackView, sound: string, edit: RowEdit, fresh?: number): void {
		this.change(rack, { sound, edit, ...(fresh === undefined ? {} : { fresh }) });
	}

	change(rack: RackView, change: SequenceChange): void {
		this.changing = this.changing.then(() => this.write(rack, change));
	}

	/** Into the clip of the hand: the card can still show the one before. */
	async write(rack: RackView, change: SequenceChange): Promise<void> {
		const song = this.p.mixer.front();
		const clip = (song && this.clips.spot(song, rack)?.clip) ?? rack.drums?.sequence.clip;
		await this.p.rack.handle({ type: 'rackStep', change, chain: rack.chain, ...(clip ? { clip } : {}) });
	}
}
