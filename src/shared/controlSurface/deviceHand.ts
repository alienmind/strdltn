// The hand on the devices of a part: the buttons around the display, the wheel and the arrows. Over an open Drum Rack the
// wheel and the arrows go from pad to pad, else the wheel goes from device to device and its press opens one.
import type { SurfaceRack } from './controller.ts';
import { deviceRow, type DeviceView } from './deviceControls.ts';
import { type DrumPad, padsOn } from './drumRows.ts';
import type { HoldKey } from './model.ts';

/** Pads in a row of a Drum Rack. */
const ROW = 4;

export interface DeviceHandHost {
	readonly rack?: SurfaceRack;
	say(text: string): void;
}

export class DeviceHand {
	private readonly host: DeviceHandHost;
	private readonly held: ReadonlySet<HoldKey>;

	/** `held`: the buttons that are down, as the controller keeps them. */
	constructor(host: DeviceHandHost, held: ReadonlySet<HoldKey>) {
		this.host = host;
		this.held = held;
	}

	/** A button over the display: picks a device, opens the one that is picked, switches it with Mute, or takes it out with Delete. Over an open one the first is the way back. */
	upper(index: number): void {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view) return;
		if (view.open) return index ? undefined : rack.open(false);
		const at = deviceRow(view) + index;
		const device = view.devices[at];
		if (!device) return;
		if (this.held.has('mute')) return device.switches ? rack.bypass(device.id) : this.host.say(`${device.title} cannot be switched off`);
		if (this.held.has('delete')) return device.switches ? rack.remove?.(device.id) : this.host.say(`${device.title} cannot be taken out of the part`);
		if (at === view.picked) return rack.open(true);
		rack.pick(device.id);
	}

	/** A button under the display of an open device: a pad of the Drum Rack, or a page. False: no device is open. */
	lower(index: number): boolean {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view?.open) return false;
		const pad = view.drum && padsOn(view.drum, view.page)[index];
		if (pad) this.pad(rack, pad, view.drum?.pads[view.drum.picked] === pad);
		else if (!view.drum && index < view.pages) rack.bank(index);
		return true;
	}

	/** Picks a pad; once more gives it a row. With Delete its row goes, with Mute it is switched off or on, with Solo it is alone. */
	private pad(rack: SurfaceRack, { sound, used }: DrumPad, again: boolean): void {
		if (this.held.has('mute') || this.held.has('solo')) return used ? rack.changePad(sound, this.held.has('mute') ? 'mute' : 'solo') : this.host.say(`${sound} does not play in this part`);
		if (this.held.has('delete')) return used ? rack.changePad(sound, 'row') : undefined;
		if (again && !used) return rack.changePad(sound, 'row');
		rack.pickPad(sound);
	}

	/** The wheel, by steps. With Shift the picked device changes places with the next one. */
	wheel(by: number, shift: boolean): void {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view) return;
		if (view.open) return view.drum ? this.step(rack, view, by) : rack.bank(Math.max(0, Math.min(view.pages - 1, view.page + by)));
		const here = view.devices[view.picked];
		if (shift && here) return here.moves ? rack.move?.(here.id, Math.sign(by)) : this.host.say(`${here.title} has its place in the sound: only pattern effects can move`);
		const device = view.devices[Math.max(0, Math.min(view.devices.length - 1, view.picked + by))];
		if (device && device !== here) rack.pick(device.id);
	}

	/** An arrow. False: no Drum Rack is open, so it is not for the devices. */
	arrow({ columns, rows }: { columns: number; rows: number }): boolean {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view?.open || !view.drum) return false;
		// The first pad is at the bottom left.
		this.step(rack, view, columns - rows * ROW);
		return true;
	}

	private step(rack: SurfaceRack, { drum }: DeviceView, by: number): void {
		const pad = drum?.pads[drum.picked + by];
		if (pad) rack.pickPad(pad.sound);
	}

	/** The press of the wheel opens the device, and gives a pad without one its row. */
	enter(): void {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view) return;
		const pad = view.open ? view.drum?.pads[view.drum.picked] : undefined;
		if (!view.open) rack.open(true);
		else if (pad && !pad.used) rack.changePad(pad.sound, 'row');
	}

	back(): void {
		if (this.host.rack?.devices()?.open) this.host.rack.open(false);
	}
}
