// The lights of an encoder surface beside its pads: the buttons over and under the display, the ones that are held with
// another, and those that page and change the view. What the buttons do is in controller.ts.
import { deviceRow, type DeviceView, PAGE } from './deviceControls.ts';
import { padsOn } from './drumRows.ts';
import type { HoldKey, LightColor } from './model.ts';
import type { Light, SurfaceSession } from './sessionPads.ts';
import type { SurfaceView } from './viewFront.ts';

const WHITE = '#ffffff';
const DIM: LightColor = { hex: WHITE, dim: true };

export interface DeviceLights {
	/** The devices of the part while the encoders are theirs. */
	view: DeviceView | undefined;
	front: SurfaceView;
	session: Pick<SurfaceSession, 'parts'>;
	/** The first part in the frame, and the one whose devices show. */
	column: number;
	selected: number | undefined;
	held: ReadonlySet<HoldKey>;
}

/** Over the display: the devices, or the way back out of the open one. A device that is off is white. */
function upperLight({ view }: DeviceLights, index: number): LightColor {
	if (!view) return undefined;
	if (view.open) return index ? undefined : { hex: WHITE };
	const at = deviceRow(view) + index;
	const device = view.devices[at];
	return device && { hex: device.off ? WHITE : (view.color ?? WHITE), ...(at === view.picked ? {} : { dim: true }) };
}

/** A pad of the open Drum Rack: in the part's color with a row, white without one. */
function padLight(view: DeviceView, drum: NonNullable<DeviceView['drum']>, index: number): LightColor {
	const pad = padsOn(drum, view.page)[index];
	return pad && { hex: pad.used && !pad.muted ? (view.color ?? WHITE) : WHITE, ...(view.page * PAGE + index === drum.picked ? {} : { dim: true }) };
}

/** Under the display: the parts in the frame, or the pages of the open device. */
function lowerLight({ view, session, column, selected }: DeviceLights, index: number): LightColor {
	if (view?.open && view.drum) return padLight(view, view.drum, index);
	if (view?.open) return index < view.pages ? { hex: view.color ?? WHITE, ...(index === view.page ? {} : { dim: true }) } : undefined;
	const part = session.parts[column + index];
	return part && { hex: part.color ?? WHITE, ...(column + index === selected ? {} : { dim: true }) };
}

/** More to see in that direction. An open device keeps the pages to itself. */
export function hasMore(view: DeviceView, by: 1 | -1): boolean {
	if (by < 0) return view.page > 0 || (!view.open && view.picked > 0);
	return view.page < view.pages - 1 || (!view.open && view.picked < view.devices.length - 1);
}

/** `stops`: the lights of the buttons that stop a part, which the lower row shows while Stop Clip is held. */
export function deviceLights(shown: DeviceLights, stops: readonly Light[]): Light[] {
	const { view, front, held } = shown;
	const row = Array.from({ length: PAGE }, (_, index) => index);
	const stop = (index: number) => stops.find(({ target }) => target.kind === 'stopColumn' && target.column === index)?.color;
	return [
		...row.map((index): Light => ({ target: { kind: 'device', index }, color: upperLight(shown, index) })),
		...row.map((index): Light => ({ target: { kind: 'lower', index }, color: held.has('stop') ? stop(index) : lowerLight(shown, index) })),
		...([-1, 1] as const).map((by): Light => ({ target: { kind: 'page', by }, color: !view || hasMore(view, by) ? DIM : undefined })),
		...(['devices', 'faders'] as const).map((name): Light => ({ target: { kind: 'view', view: name }, color: front === name ? { hex: WHITE } : DIM })),
		...(['mute', 'delete', 'stop'] as const).map((key): Light => ({ target: { kind: 'hold', key }, color: held.has(key) ? { hex: WHITE } : view || key === 'stop' ? DIM : undefined })),
	];
}
