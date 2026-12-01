// The Distort device, as Live's Saturator: the type picked from a menu in its head, the transfer curve of that type
// at the current drive (input level across, output level up, the straight line dashed under it), and the Drive and
// Volume knobs. The curve follows a knob in the hand; a band shows how loud the part comes out now.
import { DISTORT_LABELS, DISTORT_TYPES, distortCurve, distortSettings, type DistortSettings } from '../../shared/rack/distortion.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { cssContext, fitCanvas } from '../../ui/canvas.ts';
import { el } from '../../ui/dom.ts';
import { showMenuUnder } from '../../ui/menu.ts';
import type { RackComponent, RackContext } from './types.ts';

/** Superdough's types for the menu, with the shape each one gives in a few words. */
const TYPE_HINTS: Record<string, string> = {
	scurve: 'a smooth S, the default',
	soft: 'tanh, warm and round',
	hard: 'clips flat at full level',
	cubic: 'a soft knee, then tanh',
	diode: 'a diode pair, both halves',
	asym: 'one diode: even harmonics',
	fold: 'folds back over the top',
	sinefold: 'a sine folded back',
	chebyshev: 'adds even harmonics, buzzy',
};

function drawCurve(canvas: HTMLCanvasElement, settings: DistortSettings, peak: number): void {
	const width = Math.max(1, canvas.clientWidth);
	const height = Math.max(1, canvas.clientHeight);
	fitCanvas(canvas, width, height);
	const g = cssContext(canvas);
	const style = getComputedStyle(canvas);
	const grid = style.getPropertyValue('--curve-grid').trim() || style.color;
	g.clearRect(0, 0, width, height);
	const x = (v: number) => ((v + 1) / 2) * width;
	const y = (v: number) => ((1 - v) / 2) * height;
	// The output level now, as a band around the middle.
	if (peak > 0) {
		g.globalAlpha = 0.18;
		g.fillStyle = style.color;
		g.fillRect(0, y(Math.min(1, peak)), width, y(-Math.min(1, peak)) - y(Math.min(1, peak)));
		g.globalAlpha = 1;
	}
	g.strokeStyle = grid;
	g.lineWidth = 1;
	g.beginPath();
	g.moveTo(x(-1), y(0));
	g.lineTo(x(1), y(0));
	g.moveTo(x(0), y(-1));
	g.lineTo(x(0), y(1));
	g.stroke();
	g.setLineDash([3, 3]);
	g.beginPath();
	g.moveTo(x(-1), y(-1));
	g.lineTo(x(1), y(1));
	g.stroke();
	g.setLineDash([]);
	const curve = distortCurve(settings.type, settings.drive, settings.volume, Math.max(33, Math.round(width)));
	g.strokeStyle = style.color;
	g.lineWidth = 2;
	g.beginPath();
	curve.forEach((v, i) => {
		const px = (i / (curve.length - 1)) * width;
		if (i) g.lineTo(px, y(v));
		else g.moveTo(px, y(v));
	});
	g.stroke();
}

function typeButton(card: RackCard, settings: DistortSettings, ctx: RackContext): HTMLElement {
	const button = el('button', 'pg-pill on distort-type', DISTORT_LABELS[settings.type]);
	button.disabled = card.bypassed || settings.typeAt === 'string';
	button.title =
		settings.typeAt === 'string'
			? 'The type is the third field of the distort string: edit it in the code'
			: `Type: ${DISTORT_LABELS[settings.type]}, ${TYPE_HINTS[settings.type]}. Click to pick another: writes .disttype("...")`;
	button.addEventListener('click', () =>
		showMenuUnder(
			button.getBoundingClientRect(),
			DISTORT_TYPES.map((type) => ({ label: `${type === settings.type ? '✓ ' : ''}${DISTORT_LABELS[type]}: ${TYPE_HINTS[type]}`, run: () => ctx.post({ type: 'rackDistType', card: card.id, distType: type }) })),
		),
	);
	return button;
}

function distortDevice(card: RackCard, ctx: RackContext): HTMLElement {
	const node = ctx.card(card);
	node.classList.add('distort-device');
	const settings = distortSettings(card);
	node.querySelector(':scope > .card-head')?.appendChild(typeButton(card, settings, ctx));
	// The type is the menu in the head: its text cell would say it twice.
	node.querySelector('.rack-knob[data-param="disttype"]')?.remove();
	const body = el('div', 'distort-body');
	const box = body.appendChild(el('div', 'distort-box'));
	const canvas = box.appendChild(el('canvas', 'distort-curve'));
	canvas.title = 'What Distort does to the sound: input level across, output level up. The dashed line is no change; the band is how loud the part comes out now';
	const knobs = node.querySelector(':scope > .card-knobs');
	if (knobs) {
		knobs.before(body);
		body.appendChild(knobs);
	} else node.appendChild(body);
	const live = { ...settings };
	let peak = 0;
	const redraw = () => drawCurve(canvas, live, peak);
	ctx.onMove((moved, param, value) => {
		if (moved.id !== card.id) return;
		if (param.name === 'dist') live.drive = value;
		if (param.name === 'distvol') live.volume = value;
		redraw();
	});
	ctx.onSpectrum((_bins, wave) => {
		const next = wave.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
		if (Math.abs(next - peak) < 0.01) return;
		peak = next;
		redraw();
	});
	requestAnimationFrame(redraw);
	return node;
}

export const distort: RackComponent = {
	method: 'distort',
	claims: ['distort'],
	draw: (card, ctx) => [distortDevice(card, ctx)],
};
