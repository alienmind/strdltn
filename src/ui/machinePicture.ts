// The picture of a drum machine or synth: a small photo where a free one exists (machines/), else a drawing of its front.
// The Drum Rack's card and the Browser show it.
import type { Machine } from '../shared/rack/machines.ts';
import { el } from './dom.ts';
import { drawMachineFront } from './machineFront.ts';
import './machines/photos.css';
import { PHOTO_CREDITS } from './machines/photos.ts';

type Known = Machine & { readonly bank: string };

export const machineTitle = ({ maker, model }: Machine): string => (model.startsWith(maker) ? model : `${maker} ${model}`);

/** The photo of a machine with who took it, or undefined when we have none. */
export function machinePhoto(machine: Known): HTMLElement | undefined {
	const credit = PHOTO_CREDITS[machine.bank];
	if (!credit) return undefined;
	const photo = el('div', 'machine-photo');
	photo.dataset.photo = machine.bank;
	photo.setAttribute('role', 'img');
	photo.setAttribute('aria-label', machineTitle(machine));
	photo.title = `${machineTitle(machine)}. Photo: ${credit}`;
	return photo;
}

/** A picture whose size does not change once it is in the page. */
export function machinePicture(machine: Known): HTMLElement {
	const photo = machinePhoto(machine);
	if (photo) return photo;
	const canvas = el('canvas', 'machine-drawing');
	canvas.title = `${machineTitle(machine)}, drawn from its layout`;
	// It has a size and colors once it is in the page.
	requestAnimationFrame(() => canvas.isConnected && drawMachineFront(canvas, machine));
	return canvas;
}
