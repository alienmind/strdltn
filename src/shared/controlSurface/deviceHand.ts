// The hand on the devices of a part: the buttons over the display, the wheel and the arrows. Over an open Drum Rack the
// wheel and the arrows go from pad to pad, else the wheel goes from device to device and its press opens one.
import type { SurfaceRack } from './surfaceRack.ts';
import { deviceRow, type DeviceView } from './deviceControls.ts';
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

	/** A button over the display: picks a device, opens or closes the one that is picked, switches it with Mute, or takes it out with Delete. */
	upper(index: number): void {
		const { rack } = this.host;
		const view = rack?.devices();
		if (!rack || !view) return;
		const at = deviceRow(view) + index;
		const device = view.devices[at];
		if (!device) return;
		if (this.held.has('mute')) return device.switches ? rack.bypass(device.id) : this.host.say(`${device.title} cannot be switched off`);
		if (this.held.has('delete')) return device.switches ? rack.remove?.(device.id) : this.host.say(`${device.title} cannot be taken out of the part`);
		if (at === view.picked) return rack.open(!view.open);
		rack.pick(device.id);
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
