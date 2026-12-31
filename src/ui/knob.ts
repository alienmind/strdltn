// The one rotary knob of the pages: the firmware panels and the Rack of the Devices view, the macro bar of the Faders
// view and the Euclid ring of the clip editor. A 270 degree arc from 7:30 to 4:30 in the track color around a cap
// (drawn by knob.css) with a needle, the name over it and the value under it. The arithmetic is in src/shared/knobMath.ts.
//
// A hand turns it by a vertical drag (Shift for fine), the wheel, or the arrow keys, Home and End; a double click puts
// the default back. `onInput` hears every step, `onChange` the end of a gesture: the release of a drag, a pause in the
// wheel, a key, the double click. A finger takes it anywhere on its cell, up or down (sideways scrolls the view), sees
// the value above it, and turns finely when it moves far to the side. A knob on a live value listens to `onInput`; a knob that writes the code listens to
// `onChange`, so one gesture is one edit.
import { dragPixels, fineFactor, fingerTurn, fromNorm, type KnobRange, nudge, originNorm, snap, toNorm } from '../shared/knobMath.ts';
import { el, svgEl } from './dom.ts';
import { hideBubble, showBubble } from './knobBubble.ts';
import './knob.css';

export interface KnobOptions extends KnobRange {
	label: string;
	value: number;
	/** The value a double click puts back. None: the double click does nothing. */
	def?: number;
	/** Classes added to the root, beside `knob-cell`. */
	className?: string;
	title?: string;
	/** The dial's size in CSS pixels. */
	size?: number;
	format?: (value: number) => string;
	/** A disabled knob shows its value and does not turn. */
	enabled?: boolean;
	/** Milliseconds of wheel quiet before `onChange`: a burst of notches is one change. */
	wheelPause?: number;
	onInput?: (value: number) => void;
	onChange?: (value: number) => void;
	/** The hand took the knob (true) or let it go (false). */
	onHold?: (held: boolean) => void;
	onMenu?: (event: MouseEvent) => void;
}

export interface Knob {
	readonly root: HTMLElement;
	readonly value: number;
	/** True while a drag is in progress: a value from elsewhere should not pull the knob from the hand. */
	readonly held: boolean;
	/** Shows a value that came from elsewhere. Calls no callback. */
	set(value: number): void;
}

const CENTER = 22;
const RADIUS = 19;
const START = 135;
const SWEEP = 270;

function polar(radius: number, degrees: number): [number, number] {
	const rad = (degrees * Math.PI) / 180;
	return [CENTER + radius * Math.cos(rad), CENTER + radius * Math.sin(rad)];
}

function arcPath(from: number, to: number): string {
	if (Math.abs(to - from) < 0.5) return '';
	const [a, b] = from <= to ? [from, to] : [to, from];
	const [x1, y1] = polar(RADIUS, a);
	const [x2, y2] = polar(RADIUS, b);
	return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${RADIUS} ${RADIUS} 0 ${b - a > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

const TRACK = arcPath(START, START + SWEEP);

/** The arc of the dial from `from` to `to`, both 0 to 1 of its sweep, as an SVG path in the dial's 44 by 44 box. */
export function knobArc(from: number, to: number): string {
	return arcPath(START + from * SWEEP, START + to * SWEEP);
}

/** The point at `norm` (0 to 1 of the sweep) on the dial's arc, in the dial's 44 by 44 box. */
export function knobPoint(norm: number): [number, number] {
	return polar(RADIUS, START + norm * SWEEP);
}

function defaultFormat(value: number): string {
	return Math.abs(value) >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(2);
}

export function createKnob(options: KnobOptions): Knob {
	const range: KnobRange = options;
	const { format = defaultFormat, enabled = true } = options;
	const { root, dial, arc, needle, out } = knobFrame(options, enabled);
	let value = options.value;
	let held = false;
	const show = (next: number) => {
		value = next;
		const angle = START + toNorm(range, next) * SWEEP;
		arc.setAttribute('d', arcPath(START + originNorm(range) * SWEEP, angle));
		const [x1, y1] = polar(6, angle);
		const [x2, y2] = polar(12, angle);
		needle.setAttribute('x1', x1.toFixed(2));
		needle.setAttribute('y1', y1.toFixed(2));
		needle.setAttribute('x2', x2.toFixed(2));
		needle.setAttribute('y2', y2.toFixed(2));
		out.textContent = format(next);
		root.setAttribute('aria-valuenow', String(next));
	};
	show(snap(range, value));

	const knob: Knob = {
		root,
		get value() {
			return value;
		},
		get held() {
			return held;
		},
		set: (next) => void (held || show(next)),
	};
	attachMenu(root, options);
	if (!enabled) return knob;

	root.tabIndex = 0;
	const input = (next: number) => {
		if (next === value) return false;
		show(next);
		options.onInput?.(next);
		return true;
	};
	const hold = (on: boolean, changed: boolean) => {
		held = on;
		root.classList.toggle('dragging', on);
		options.onHold?.(on);
		if (!on && changed) options.onChange?.(value);
	};
	attachDrag(dial, range, () => value, input, hold);
	attachFinger(root, range, {
		current: () => value,
		input,
		hold,
		show: () => showBubble(root, options.label, format(value)),
		reset: () => {
			if (options.def === undefined) return;
			input(options.def);
			options.onChange?.(options.def);
		},
	});
	attachWheelAndKeys(root, range, () => value, input, () => options.onChange?.(value), options.wheelPause ?? 150);
	attachDefault(root, dial, options, input);
	return knob;
}

/** The knob's elements: the cell, the dial with its track, arc and needle, the name and the value. */
function knobFrame(options: KnobOptions, enabled: boolean) {
	const size = options.size ?? 42;
	const root = el('div', `knob-cell${options.className ? ` ${options.className}` : ''}${enabled ? '' : ' disabled'}`);
	root.setAttribute('role', 'slider');
	root.setAttribute('aria-label', options.label);
	root.setAttribute('aria-valuemin', String(Math.min(options.min, options.max)));
	root.setAttribute('aria-valuemax', String(Math.max(options.min, options.max)));
	if (options.title) root.title = options.title;
	root.appendChild(el('span', 'pname', options.label));
	const dial = root.appendChild(el('div', 'knob-dial'));
	const svg = dial.appendChild(svgEl('svg', { viewBox: '0 0 44 44', width: size, height: size, class: 'knob-svg' }));
	svg.appendChild(svgEl('path', { d: TRACK, class: 'knob-track' }));
	const arc = svg.appendChild(svgEl('path', { d: '', class: 'knob-arc' }));
	const needle = svg.appendChild(svgEl('line', { class: 'knob-needle' }));
	const out = root.appendChild(el('span', 'pvalue'));
	return { root, dial, arc, needle, out };
}

/** A double click puts the default back. */
function attachDefault(root: HTMLElement, dial: HTMLElement, options: KnobOptions, input: (value: number) => boolean): void {
	if (options.def !== undefined) {
		const def = options.def;
		dial.addEventListener('dblclick', (event) => {
			event.preventDefault();
			// Two taps of a finger are counted in `attachFinger`: not every browser makes them a double click.
			if (root.classList.contains('touched')) return;
			input(def);
			options.onChange?.(def);
		});
	}
}

/** A right click opens the menu, also on a knob that cannot be turned: a wave on it is changed there. */
function attachMenu(root: HTMLElement, options: KnobOptions): void {
	root.addEventListener('contextmenu', (event) => {
		if (!options.onMenu) return;
		event.preventDefault();
		options.onMenu(event);
	});
}

/** Vertical drag on the dial: up turns right. `hold(false, changed)` at the release. */
function attachDrag(dial: HTMLElement, range: KnobRange, current: () => number, input: (value: number) => boolean, hold: (on: boolean, changed: boolean) => void): void {
	dial.addEventListener('pointerdown', (event) => {
		if (event.button !== 0 || event.pointerType === 'touch') return;
		event.preventDefault();
		dial.setPointerCapture(event.pointerId);
		let lastY = event.clientY;
		let norm = toNorm(range, current());
		let changed = false;
		hold(true, false);
		const move = (ev: PointerEvent) => {
			norm = Math.max(0, Math.min(1, norm + ((lastY - ev.clientY) / dragPixels(range)) * (ev.shiftKey ? fineFactor(range) : 1)));
			lastY = ev.clientY;
			if (input(fromNorm(range, norm))) changed = true;
		};
		const end = () => {
			dial.removeEventListener('pointermove', move);
			dial.removeEventListener('pointerup', end);
			dial.removeEventListener('pointercancel', end);
			hold(false, changed);
		};
		dial.addEventListener('pointermove', move);
		dial.addEventListener('pointerup', end);
		dial.addEventListener('pointercancel', end);
	});
}

interface FingerActions {
	current(): number;
	input(value: number): boolean;
	hold(on: boolean, changed: boolean): void;
	/** Shows the value where the finger does not cover it. */
	show(): void;
	/** Two taps: the default again. */
	reset(): void;
}

/** A finger holds the knob after this many pixels up or down: less is a tap, or the start of a scroll sideways. */
const FINGER_START = 5;
const TWO_TAPS_MS = 350;

function attachFinger(root: HTMLElement, range: KnobRange, act: FingerActions): void {
	let lastTap = 0;
	root.addEventListener('pointerdown', (event) => {
		root.classList.toggle('touched', event.pointerType === 'touch');
		if (event.pointerType !== 'touch' || !event.isPrimary) return;
		const from = { x: event.clientX, y: event.clientY };
		let lastY = from.y;
		let norm = toNorm(range, act.current());
		let held = false;
		let changed = false;
		const move = (ev: PointerEvent) => {
			if (!held) {
				if (Math.abs(ev.clientY - from.y) < FINGER_START) return;
				held = true;
				lastY = ev.clientY;
				root.setPointerCapture(ev.pointerId);
				act.hold(true, false);
			}
			norm = Math.max(0, Math.min(1, norm + fingerTurn(range, lastY - ev.clientY, ev.clientX - from.x)));
			lastY = ev.clientY;
			if (act.input(fromNorm(range, norm))) changed = true;
			act.show();
		};
		const end = (ev: PointerEvent) => {
			root.removeEventListener('pointermove', move);
			root.removeEventListener('pointerup', end);
			root.removeEventListener('pointercancel', end);
			hideBubble();
			if (held) return act.hold(false, changed);
			if (ev.type === 'pointercancel') return;
			const second = ev.timeStamp - lastTap < TWO_TAPS_MS;
			lastTap = second ? 0 : ev.timeStamp;
			if (second) act.reset();
		};
		root.addEventListener('pointermove', move);
		root.addEventListener('pointerup', end);
		root.addEventListener('pointercancel', end);
	});
}

/** The wheel (a change after a pause) and the keys (a change on each key). */
function attachWheelAndKeys(root: HTMLElement, range: KnobRange, current: () => number, input: (value: number) => boolean, change: () => void, pause: number): void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	root.addEventListener(
		'wheel',
		(event) => {
			event.preventDefault();
			if (!input(nudge(range, current(), event.deltaY < 0 ? 1 : -1, event.shiftKey ? 0.005 : 0.025))) return;
			clearTimeout(timer);
			timer = setTimeout(change, pause);
		},
		{ passive: false },
	);
	root.addEventListener('keydown', (event) => {
		const share = event.shiftKey ? 0.01 : 0.05;
		const target =
			event.key === 'ArrowUp' || event.key === 'ArrowRight'
				? nudge(range, current(), 1, share)
				: event.key === 'ArrowDown' || event.key === 'ArrowLeft'
					? nudge(range, current(), -1, share)
					: event.key === 'Home'
						? fromNorm(range, 0)
						: event.key === 'End'
							? fromNorm(range, 1)
							: undefined;
		if (target === undefined) return;
		event.preventDefault();
		if (input(target)) change();
	});
}
