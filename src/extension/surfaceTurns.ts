// The controls of a Rack that a control surface turns, written into the song: a slider moves the sound at once, a plain
// number, a name and a row of the Drum Rack are written when the hand rests, as one edit.
import type { Parts } from './parts';
import type { RackView } from '../shared/devices';
import type { DeviceControl } from '../shared/controlSurface/deviceControls';
import { padOf, rowChanges } from '../shared/controlSurface/drumRows';
import type { RackChange, RackParam } from '../shared/rack/types';
import type { SurfaceDrums } from './surfaceDrums';

/** A plain number is written this long after the last turn: one edit for a gesture. */
export const SETTLE_MS = 300;
/** For this long the value of a moved control counts more than the one in the code, which follows it. */
const LIVE_MS = 1500;

const place = (part: string, card: string, param: string): string => `${part}/${card}/${param}`;

export class SurfaceTurns {
	private readonly live = new Map<string, { value: number; at: number }>();
	private pending = new Map<string, RackChange>();
	/** As `pending`, of the controls with names. */
	private chosen = new Map<string, { card: string; param: string; value: string }>();
	private pendingChain = 0;
	/** The row of a Drum Rack being turned: its values by the name of the control. */
	private row?: { rack: RackView; sound: string; turned: Map<string, number> } | undefined;
	private timer?: ReturnType<typeof setTimeout>;

	constructor(
		private readonly p: Pick<Parts, 'rack'>,
		private readonly drums: SurfaceDrums,
		private readonly racks: () => readonly RackView[],
	) {}

	/** A slider moved, by a hand here or elsewhere. */
	moved(slider: number, value: number): void {
		this.live.set(`${slider}`, { value, at: Date.now() });
	}

	/** What a control was just turned to. */
	value(rack: RackView, card: string, param: Pick<RackParam, 'name' | 'slider'>): number | undefined {
		const heard = this.live.get(param.slider === undefined ? place(rack.name, card, param.name) : `${param.slider}`);
		return heard && Date.now() - heard.at < LIVE_MS ? heard.value : undefined;
	}

	turn(rack: RackView, control: DeviceControl, value: number): void {
		const change = { card: control.card, param: control.param, value };
		if (control.slider !== undefined) {
			this.moved(control.slider, value);
			return void this.p.rack.handle({ type: 'rackKnob', changes: [change], phase: 'move', chain: rack.chain });
		}
		const sound = padOf(control.card);
		if (sound !== undefined) return this.turnRow(rack, sound, control, value);
		if (this.pendingChain !== rack.chain) this.write();
		const key = place(rack.name, control.card, control.param);
		this.live.set(key, { value, at: Date.now() });
		const name = control.options?.[value];
		if (name === undefined) this.pending.set(key, change);
		else this.chosen.set(key, { card: control.card, param: control.param, value: name });
		this.pendingChain = rack.chain;
		this.settle();
	}

	/** How a row of the Sequence plays is in the string of the part. */
	private turnRow(rack: RackView, sound: string, control: DeviceControl, value: number): void {
		if (this.row?.sound !== sound || this.row.rack.chain !== rack.chain) this.write();
		this.row ??= { rack, sound, turned: new Map() };
		this.row.turned.set(control.param, value);
		this.live.set(place(rack.name, control.card, control.param), { value, at: Date.now() });
		this.settle();
	}

	private settle(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.write(), SETTLE_MS);
	}

	/** One after the other: each change is worked out from the code the one before left. */
	private async writeRow(): Promise<void> {
		const { row } = this;
		this.row = undefined;
		if (!row) return;
		const rack = this.racks().find((r) => r.chain === row.rack.chain && r.name === row.rack.name);
		if (rack?.drums) for (const change of rowChanges(rack.drums, row.sound, row.turned)) await this.drums.write(rack, change);
	}

	/** What waits is written now: before another edit, which would be worked out from the code without it. */
	write(): void {
		clearTimeout(this.timer);
		void this.writeRow();
		const names = [...this.chosen.values()];
		this.chosen = new Map();
		for (const name of names) void this.p.rack.handle({ type: 'rackText', ...name, chain: this.pendingChain });
		if (!this.pending.size) return;
		const changes = [...this.pending.values()];
		this.pending = new Map();
		void this.p.rack.handle({ type: 'rackKnob', changes, phase: 'end', chain: this.pendingChain });
	}

	dispose(): void {
		clearTimeout(this.timer);
	}
}
