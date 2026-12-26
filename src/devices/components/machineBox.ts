// The picture of the drum machine or synth a bank's sounds come from, with its maker and name under it: a small photo
// where a free one exists (../machines/), else a drawing of its front.
import { machineOf } from '../../shared/rack/machines.ts';
import { el } from '../../ui/dom.ts';
import { drawMachineFront } from '../../ui/machineFront.ts';
import { plotBox } from '../../ui/plot.ts';
import { MACHINE_PHOTOS } from '../machines/photos.ts';
import type { RackContext } from './types.ts';

/** The picture for `bank` (`RolandTR909`, `tr909`), or undefined for a bank that is no machine we know. */
export function machineBox(bank: string | undefined, ctx: RackContext): HTMLElement | undefined {
	const machine = machineOf(bank);
	if (!machine) return undefined;
	const box = el('figure', 'machine-box');
	box.dataset.machine = machine.bank;
	const name = `${machine.maker} ${machine.model}`;
	const photo = MACHINE_PHOTOS[machine.bank];
	if (photo) {
		const image = box.appendChild(el('img', 'machine-photo'));
		image.src = photo.file;
		image.alt = name;
		image.title = `${name}. Photo: ${photo.credit}`;
	} else {
		const plot = plotBox('machine-front', `${name}, drawn from its layout`, (canvas) => drawMachineFront(canvas, machine));
		box.appendChild(plot.root);
		ctx.onDispose(() => plot.dispose());
	}
	const plate = box.appendChild(el('figcaption', 'machine-name'));
	plate.append(el('span', 'machine-maker', machine.maker), el('b', '', machine.model));
	return box;
}
