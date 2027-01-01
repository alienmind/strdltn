// The virtual Push drawn as the device: one SVG from the plan in pushFace.ts, which scales with the page, and the display as a canvas
// inside it. The picture is our own, and it carries no name or sign of the maker.
import { BUTTONS, buttonLight, type FaceButton, type FaceKnob, KNOBS, lightHex, PADS, PLATE, PLATES, SCREEN, STRIP } from '../shared/controlSurface/pushFace.ts';
import { el, svgEl } from '../ui/dom.ts';
import { display } from './display.ts';
import { asButton, asEncoder, asJog, asPad, type Send } from './hand.ts';
import { ICONS } from './icons.ts';
import { sideLayout } from '../shared/surfaceSides.ts';
import { Sides } from './sides.ts';
import type { MountSkin } from './skin.ts';

const FIRST_PAD = 36;
/** Steps of a whole turn of an encoder, and of the jog wheel. */
const TURN = 210;
const JOG_TURN = 24;
const GAP = 1.5;
/** The marks of the touch strip. */
const MARKS = 16;

type Light = { hex: string; dim: boolean } | undefined;

function shine(node: SVGElement, light: Light): void {
	node.classList.toggle('lit', !!light);
	node.classList.toggle('dim', !!light?.dim);
	if (light) node.style.setProperty('--light', light.hex);
	else node.style.removeProperty('--light');
}

function named(node: SVGElement, name: string): SVGElement {
	node.appendChild(svgEl('title')).textContent = name;
	node.setAttribute('role', 'button');
	node.setAttribute('aria-label', name);
	return node;
}

/** Words on a button: two go on two lines. */
function label({ name, x, y, width, height }: FaceButton): SVGElement {
	const words = name.split(' ');
	const text = svgEl('text', { x: x + width / 2, y: y + height / 2, class: 'print' });
	const long = Math.max(...words.map((word) => word.length));
	text.style.fontSize = `${Math.min(9.5, (width - 6) / (long * 0.56))}px`;
	words.forEach((word, i) => {
		const line = text.appendChild(svgEl('tspan', { x: x + width / 2, dy: i ? '1.15em' : `${0.36 - (words.length - 1) * 0.575}em` }));
		line.textContent = word;
	});
	return text;
}

function button(face: FaceButton, send: Send): SVGElement {
	const { x, y, width, height, icon, controller, name } = face;
	const node = named(svgEl('g', { class: 'button', 'data-cc': controller }), name);
	node.appendChild(svgEl('rect', { x: x + GAP, y: y + GAP, width: width - 2 * GAP, height: height - 2 * GAP, rx: 4, class: 'cap' }));
	node.appendChild(icon ? svgEl('path', { d: ICONS[icon], transform: `translate(${x + width / 2} ${y + height / 2})${icon === 'line' ? ` scale(${Math.min(2.4, width / 32)} 1)` : ''}`, class: 'icon' }) : label(face));
	asButton(node, controller, send);
	return node;
}

function knob({ name, x, y, radius, controller, touch, press }: FaceKnob, send: Send): SVGElement {
	const node = named(svgEl('g', { class: `knob${controller === undefined ? ' idle' : ''}`, transform: `translate(${x} ${y})` }), name);
	node.appendChild(svgEl('circle', { r: radius + 3, class: 'well' }));
	node.appendChild(svgEl('circle', { r: radius, class: 'skirt', fill: 'url(#push-knob-skirt)' }));
	const cap = node.appendChild(svgEl('g'));
	cap.appendChild(svgEl('circle', { r: radius * 0.8, class: 'top', fill: 'url(#push-knob-top)' }));
	cap.appendChild(svgEl('line', press === undefined ? { y1: -radius * 0.74, y2: -radius * 0.42, class: 'mark' } : { y1: -radius * 0.7, y2: -radius * 0.58, class: 'mark' }));
	let angle = 0;
	const turned = (around: number) => (steps: number) => cap.setAttribute('transform', `rotate(${(angle += (steps * 360) / around)})`);
	if (controller === undefined) return node;
	if (press === undefined) asEncoder(node, { controller, ...(touch === undefined ? {} : { touch }) }, send, turned(TURN));
	else asJog(node, { controller, press }, send, turned(JOG_TURN));
	return node;
}

/** The wheel can be pushed to the left and to the right: two arrows beside its middle. */
function nudges({ x, y, radius }: FaceKnob, send: Send): SVGElement[] {
	return ([['left', 93, -1], ['right', 95, 1]] as const).map(([icon, controller, side]) => {
		const node = named(svgEl('g', { class: 'nudge', transform: `translate(${x + side * radius * 0.6} ${y})` }), icon === 'left' ? 'Push the wheel to the left: back' : 'Push the wheel to the right');
		node.append(svgEl('circle', { r: 13, class: 'hit' }), svgEl('path', { d: ICONS[icon], class: 'icon' }));
		asButton(node, controller, send);
		return node;
	});
}

function pads(send: Send): SVGElement[][] {
	return Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, column) => {
		const [x, y] = [PADS.x + column * PADS.pitchX, PADS.y + row * PADS.pitchY];
		const node = named(svgEl('g', { class: 'pad' }), `Pad ${column + 1}, ${row + 1}`);
		node.append(
			svgEl('rect', { x, y, width: PADS.width, height: PADS.height, rx: 5, class: 'rubber' }),
			svgEl('rect', { x, y, width: PADS.width, height: PADS.height, rx: 5, class: 'glow' }),
			svgEl('rect', { x: x + 1, y: y + 1, width: PADS.width - 2, height: PADS.height - 2, rx: 4, class: 'edge' }),
		);
		asPad(node, FIRST_PAD + (7 - row) * 8 + column, send);
		return node;
	}));
}

function shades(): SVGElement {
	const defs = svgEl('defs');
	const shade = (kind: 'linearGradient' | 'radialGradient', id: string, attrs: Record<string, string>, stops: [string, string][]) => {
		const node = defs.appendChild(svgEl(kind, { id: `push-${id}`, ...attrs }));
		for (const [offset, name] of stops) node.appendChild(svgEl('stop', { offset, class: name }));
	};
	shade('linearGradient', 'plate', { x1: '0', y1: '0', x2: '0', y2: '1' }, [['0', 'plate-top'], ['1', 'plate-bottom']]);
	shade('linearGradient', 'knob-skirt', { x1: '0', y1: '0', x2: '0', y2: '1' }, [['0', 'skirt-top'], ['1', 'skirt-bottom']]);
	shade('radialGradient', 'knob-top', { cx: '.5', cy: '.3', r: '.8' }, [['0', 'knob-light'], ['1', 'knob-dark']]);
	return defs;
}

function strip(): SVGElement {
	const node = named(svgEl('g', { class: 'strip' }), 'Touch strip');
	node.appendChild(svgEl('rect', { ...STRIP, rx: 5 }));
	for (let i = 0; i < MARKS; i++) node.appendChild(svgEl('circle', { cx: STRIP.x + STRIP.width - 11, cy: STRIP.y + ((i + 0.5) * STRIP.height) / MARKS, r: 1.6 }));
	return node;
}

/** The plate and the room for its shadow. */
const [WIDTH, HEIGHT] = [PLATE.width + 28, PLATE.height + 28];

/** The Push in the middle of its place, with the rows of the parts in what is left. */
function stageOf(svg: SVGElement, sides: Sides): HTMLElement {
	const stage = el('div', 'push-stage');
	stage.append(sides.levels, svg, sides.sounds);
	new ResizeObserver(() => {
		const { place, width, side } = sideLayout(stage.clientWidth, stage.clientHeight, WIDTH / HEIGHT);
		stage.dataset.sides = place;
		stage.style.setProperty('--push-width', `${width}px`);
		stage.style.setProperty('--side', `${side}px`);
	}).observe(stage);
	return stage;
}

export const pushSkin: MountSkin = (root, send, side) => {
	const svg = svgEl('svg', { viewBox: `-14 -14 ${WIDTH} ${HEIGHT}`, class: 'push' });
	svg.append(shades(), svgEl('rect', { x: -8, y: -8, width: PLATE.width + 16, height: PLATE.height + 16, rx: 22, class: 'rim' }), svgEl('rect', { width: PLATE.width, height: PLATE.height, rx: 16, class: 'plate', fill: 'url(#push-plate)' }));
	for (const plate of PLATES) svg.appendChild(svgEl('rect', { ...plate, rx: 6, class: 'group' }));
	svg.appendChild(strip());
	const buttons = new Map(BUTTONS.map((face) => [face.controller, svg.appendChild(button(face, send))]));
	const grid = pads(send);
	for (const row of grid) svg.append(...row);
	for (const face of KNOBS) {
		svg.appendChild(knob(face, send));
		if (face.press !== undefined) svg.append(...nudges(face, send));
	}
	const screen = display();
	const glass = svg.appendChild(svgEl('foreignObject', SCREEN));
	glass.appendChild(screen.canvas);
	svg.appendChild(svgEl('rect', { x: SCREEN.x - 5, y: SCREEN.y - 5, width: SCREEN.width + 10, height: SCREEN.height + 10, rx: 6, class: 'glass' }));
	const sides = new Sides(side);
	root.appendChild(stageOf(svg, sides));
	return {
		lights({ pads: lit, buttons: values }) {
			grid.forEach((row, r) => row.forEach((pad, c) => shine(pad, lightHex(lit[r]?.[c] ?? 0))));
			for (const [controller, value] of values) {
				const node = buttons.get(controller);
				if (node) shine(node, buttonLight(controller, value));
			}
		},
		screen: screen.show,
		parts: (parts) => sides.parts(parts),
		peaks: (peaks) => sides.peaks(peaks),
	};
};
