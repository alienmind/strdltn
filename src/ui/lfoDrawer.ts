// The LFO drawer, for a fader and for a knob of the Rack: a wave of Strudel's in place of a number. The page that opens it
// writes the edit. See "LFO drawer" in doc/ARCHITECTURE.md.
import { LFO_SHAPES, type Lfo, lfoExpression, lfoValue } from '../shared/lfoShape.ts';
import { moveNumber, movePeriod, stepFor } from '../shared/numberStep.ts';
import { el } from './dom.ts';
import { moveByHand } from './numberHand.ts';
import { closePopover, isOpen, openPopover, placeUnder } from './popover.ts';

let drawer: HTMLElement | undefined;
let drawerFrame = 0;

export function closeLfo(): void {
	if (isOpen(drawer)) closePopover();
}

/** The song's cycle now; undefined while it does not play. */
export type CycleReader = () => number | undefined;

export interface LfoTarget {
	/** "gain of drums". */
	title: string;
	initial: Lfo;
	apply(lfo: Lfo): void;
	/** Puts back what the LFO replaced: only for one that is in the song. */
	remove?(): void;
}

/**
 * "Modulate (LFO)...": the wave, its rate in cycles and its range, with the curve of one
 * turn and a playhead on the song's clock. Apply writes it in place of the slider.
 */
export function openLfo(target: LfoTarget, at: { left: number; bottom: number; top?: number }, now: CycleReader): void {
	const lfo: Lfo = { ...target.initial };
	const pop = el('div', 'popover lfo');
	drawer = pop;
	openPopover(pop, () => {
		cancelAnimationFrame(drawerFrame);
		drawer = undefined;
	});
	pop.appendChild(el('div', 'pop-title', `LFO on ${target.title}`));
	const shapes = pop.appendChild(el('div', 'shapes'));
	const shapeButtons = LFO_SHAPES.map((shape) => {
		const button = shapes.appendChild(el('button', 'pill', shape));
		button.addEventListener('click', () => {
			lfo.shape = shape;
			update();
		});
		return button;
	});
	const fields = pop.appendChild(el('div', 'lfo-fields'));
	const field = (label: string, value: number, title: string, set: (n: number) => void, move: LfoField['move'], min?: number) => lfoField(fields, { label, value, title: `${title}.\nDrag up or down or turn the wheel, Shift for fine steps; click to type`, move, min }, (n) => {
		set(n);
		update();
	});
	// One step for both ends, from the range as it was when the drawer opened: it does not change under the hand.
	const step = stepFor(lfo.max - lfo.min || lfo.max);
	const moveEnd: LfoField['move'] = (n, count, fine) => moveNumber(n, fine ? step / 10 : step, count);
	field('Rate', lfo.period, 'Cycles for one turn of the wave: 4 is .slow(4), 0.25 is .fast(4)', (n) => n > 0 && (lfo.period = n), (n, count, fine) => movePeriod(n, count, fine, FASTEST), FASTEST);
	field('Min', lfo.min, 'The lowest value', (n) => (lfo.min = n), moveEnd);
	field('Max', lfo.max, 'The highest value', (n) => (lfo.max = n), moveEnd);
	const canvas = pop.appendChild(el('canvas', 'lfo-preview'));
	const code = pop.appendChild(el('code', 'lfo-code'));
	lfoActions(pop, target, lfo);
	function update(): void {
		shapeButtons.forEach((button, i) => button.classList.toggle('on', LFO_SHAPES[i] === lfo.shape));
		code.textContent = lfoExpression(lfo);
	}
	function frame(): void {
		if (!drawer) return;
		drawPreview(canvas, lfo, now());
		drawerFrame = requestAnimationFrame(frame);
	}
	update();
	placeUnder(pop, at);
	frame();
}

/** The shortest turn of a wave, in cycles. */
const FASTEST = 0.0625;

interface LfoField {
	label: string;
	value: number;
	title: string;
	/** The number `count` steps on from `n`. */
	move(n: number, count: number, fine: boolean): number;
	min?: number;
}

/** A number field of the LFO drawer. `changed` gets each valid number as it is typed or moved. */
function lfoField(fields: HTMLElement, f: LfoField, changed: (n: number) => void): HTMLInputElement {
	const wrap = fields.appendChild(el('label', 'lfo-field'));
	wrap.appendChild(el('span', '', f.label));
	const input = wrap.appendChild(el('input', 'num'));
	input.type = 'number';
	input.step = 'any';
	if (f.min !== undefined) input.min = String(f.min);
	input.value = String(f.value);
	wrap.title = f.title;
	input.addEventListener('input', () => {
		const n = Number(input.value);
		if (Number.isFinite(n) && (f.min === undefined || n >= f.min)) changed(n);
	});
	moveByHand(input, (count, fine) => {
		const n = f.move(Number(input.value) || 0, count, fine);
		input.value = String(n);
		changed(n);
	});
	return input;
}

/** Remove (for an LFO of the song), Cancel and Apply. */
function lfoActions(pop: HTMLElement, target: LfoTarget, lfo: Lfo): void {
	const actions = pop.appendChild(el('div', 'pop-actions'));
	if (target.remove) {
		const remove = actions.appendChild(el('button', 'tool', 'Remove LFO'));
		remove.title = 'Put back what was there before';
		remove.addEventListener('click', () => {
			target.remove?.();
			closeLfo();
		});
	}
	actions.appendChild(el('span', 'spacer'));
	const cancel = actions.appendChild(el('button', 'tool', 'Cancel'));
	cancel.addEventListener('click', closeLfo);
	const apply = actions.appendChild(el('button', 'tool accent', 'Apply'));
	apply.addEventListener('click', () => {
		target.apply({ ...lfo });
		closeLfo();
	});
}

/** One turn of the wave (at least one cycle), its range at the left, and where the song is in it. */
function drawPreview(canvas: HTMLCanvasElement, lfo: Lfo, now: number | undefined): void {
	const dpr = devicePixelRatio;
	const width = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr)));
	const height = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr)));
	const g = canvas.getContext('2d')!;
	g.clearRect(0, 0, width, height);
	const style = getComputedStyle(canvas);
	const span = Math.max(1, lfo.period);
	const start = now === undefined ? 0 : Math.floor(now / span) * span;
	const lo = Math.min(lfo.min, lfo.max);
	const hi = Math.max(lfo.min, lfo.max);
	const pad = 6 * dpr;
	const y = (v: number) => (hi === lo ? height / 2 : height - pad - ((v - lo) / (hi - lo)) * (height - 2 * pad));
	// The cycles as faint lines.
	g.fillStyle = 'rgba(128, 128, 128, .25)';
	for (let c = 1; c < span; c++) g.fillRect(Math.round((c / span) * width), 0, Math.max(1, dpr), height);
	g.strokeStyle = style.color;
	g.lineWidth = 1.5 * dpr;
	g.beginPath();
	const steps = Math.max(64, Math.round(width / dpr));
	for (let i = 0; i <= steps; i++) {
		const cycle = start + (i / steps) * span;
		const px = (i / steps) * width;
		const py = y(lfoValue(lfo, cycle));
		if (i) g.lineTo(px, py);
		else g.moveTo(px, py);
	}
	g.stroke();
	if (now !== undefined) {
		const px = ((now - start) / span) * width;
		g.fillStyle = style.getPropertyValue('--playhead').trim() || style.color;
		g.fillRect(Math.round(px), 0, Math.max(1, Math.round(dpr)), height);
		g.beginPath();
		g.arc(px, y(lfoValue(lfo, now)), 3 * dpr, 0, Math.PI * 2);
		g.fill();
	}
}
