// Picks a track color: the palette as swatches, and below it a field of shades with a hue bar for any other color. Used
// by the Faders and by the square of a `// @color` line in the code. Not the browser's own color window: it takes the
// page's focus, and a popover closes on that. A drag shows its color here and is given once, when the hand lets go, so
// it is one step to undo.
import { fromHsv, type Hsv, resolveTrackColor, toHsv, TRACK_PALETTE } from '../shared/colors.ts';
import { el } from './dom.ts';
import './colorPicker.css';

export interface ColorPick {
	/** The color now: a palette name or a hex code. */
	color: string | undefined;
	/** A palette name or `#rrggbb`. `done` for a swatch, false for the field, where the hand may go on. */
	pick(color: string, done: boolean): void;
}

const share = (at: number, from: number, size: number) => Math.max(0, Math.min(1, (at - from) / (size || 1)));

/** Follows a pointer over `node` from press to release, as shares of its width and height. */
function drag(node: HTMLElement, moved: (x: number, y: number) => void, released: () => void): void {
	const at = (event: PointerEvent) => {
		const box = node.getBoundingClientRect();
		moved(share(event.clientX, box.left, box.width), share(event.clientY, box.top, box.height));
	};
	node.addEventListener('pointerdown', (event) => {
		event.preventDefault();
		node.setPointerCapture(event.pointerId);
		at(event);
	});
	node.addEventListener('pointermove', (event) => node.hasPointerCapture(event.pointerId) && at(event));
	node.addEventListener('pointerup', (event) => {
		at(event);
		released();
	});
}

function swatches({ color, pick }: ColorPick): HTMLElement {
	const now = resolveTrackColor(color)?.hex;
	const grid = el('div', 'color-grid');
	for (const swatch of TRACK_PALETTE) {
		const button = grid.appendChild(el('button', `color-swatch${now === swatch.hex ? ' active' : ''}`));
		button.style.setProperty('--swatch', swatch.hex);
		button.title = `${swatch.name} (// @color ${swatch.name})`;
		button.addEventListener('click', () => pick(swatch.name, true));
	}
	return grid;
}

/** The picker, to be put in a popover. */
export function colorPicker(options: ColorPick): HTMLElement {
	const root = el('div', 'color-picker');
	root.appendChild(swatches(options));
	const field = root.appendChild(el('div', 'color-field'));
	field.appendChild(el('span', 'color-dot'));
	field.title = 'Drag for a shade';
	const hue = root.appendChild(el('div', 'color-hue'));
	hue.appendChild(el('span', 'color-dot'));
	hue.title = 'Drag for a color';
	const code = root.appendChild(el('input', 'color-code'));
	code.spellcheck = false;
	code.title = 'A hex code or a palette name';

	let hsv: Hsv = toHsv(resolveTrackColor(options.color)?.hex ?? TRACK_PALETTE[0]?.hex ?? '');
	const draw = () => {
		root.style.setProperty('--picked', fromHsv(hsv));
		root.style.setProperty('--hue', String(hsv.h));
		root.style.setProperty('--sat', String(hsv.s));
		root.style.setProperty('--val', String(hsv.v));
		code.value = fromHsv(hsv);
	};
	const give = () => options.pick(fromHsv(hsv), false);
	drag(field, (x, y) => { hsv = { ...hsv, s: x, v: 1 - y }; draw(); }, give);
	drag(hue, (x) => { hsv = { ...hsv, h: x * 360 }; draw(); }, give);
	code.addEventListener('change', () => {
		const typed = resolveTrackColor(code.value);
		if (typed) hsv = toHsv(typed.hex);
		draw();
		if (typed) give();
	});
	draw();
	return root;
}
