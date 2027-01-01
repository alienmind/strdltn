// The virtual Push as plain squares, buttons and sliders with the names of the controls in words.
import { BUTTONS, buttonLight, KNOBS, lightHex } from '../shared/controlSurface/pushFace.ts';
import { el } from '../ui/dom.ts';
import { display } from './display.ts';
import { asButton, asEncoder, asJog, asPad } from './hand.ts';
import type { MountSkin } from './skin.ts';

const FIRST_PAD = 36;
const isRow = (controller: number, first: number) => controller >= first && controller < first + 8;
/** Under these the buttons have rows of their own. */
const ROWS = [102, 20, 36];

export const plainSkin: MountSkin = (root, send) => {
	const box = root.appendChild(el('div', 'plain'));
	const nodes = new Map<number, HTMLElement>();
	const button = (controller: number, name: string) => {
		const node = el('button', 'plain-button', name);
		asButton(node, controller, send);
		nodes.set(controller, node);
		return node;
	};
	const row = (className: string, children: HTMLElement[]) => box.appendChild(el('div', className)).append(...children);
	const of = (first: number) => BUTTONS.filter(({ controller }) => isRow(controller, first)).map(({ controller, name }) => button(controller, name));
	const knobs = KNOBS.flatMap(({ name, controller, touch, press }) => {
		if (controller === undefined) return [];
		const node = el('div', 'plain-knob', name);
		if (press === undefined) asEncoder(node, { controller, ...(touch === undefined ? {} : { touch }) }, send, () => {});
		else asJog(node, { controller, press }, send, () => {});
		return [node];
	});
	const screen = display();
	row('plain-row', knobs.slice(0, 8));
	row('plain-row', of(102));
	box.appendChild(screen.canvas);
	row('plain-row', of(20));
	const pads = Array.from({ length: 64 }, (_, i) => {
		const pad = el('button', 'plain-pad');
		pad.setAttribute('aria-label', `Pad ${(i % 8) + 1}, ${Math.floor(i / 8) + 1}`);
		asPad(pad, FIRST_PAD + (7 - Math.floor(i / 8)) * 8 + (i % 8), send);
		return pad;
	});
	row('plain-pads', pads);
	row('plain-row', of(36));
	row('plain-others', [...knobs.slice(8), button(93, 'Wheel left'), ...BUTTONS.filter(({ controller }) => !ROWS.some((first) => isRow(controller, first))).map(({ controller, name }) => button(controller, name))]);
	const shine = (node: HTMLElement | undefined, light: { hex: string; dim: boolean } | undefined) => {
		node?.classList.toggle('lit', !!light);
		node?.classList.toggle('dim', !!light?.dim);
		node?.style.setProperty('--light', light?.hex ?? 'transparent');
	};
	return {
		lights({ pads: lit, buttons }) {
			pads.forEach((pad, i) => shine(pad, lightHex(lit[Math.floor(i / 8)]?.[i % 8] ?? 0)));
			for (const [controller, value] of buttons) shine(nodes.get(controller), buttonLight(controller, value));
		},
		screen: screen.show,
	};
};
