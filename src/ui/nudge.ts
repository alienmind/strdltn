// - and + beside a number, for a finger: a tap is one step, a held button goes on. The number is sent once, a
// moment after the last tap, and until then the taps count on from what is shown.
import { el } from './dom.ts';

const HOLD_MS = 400;
const FAST_MS = 70;
const SEND_MS = 350;

export interface Nudged {
	/** The number now; undefined when it cannot be changed. */
	now(): number | undefined;
	/** The number `by` steps on. */
	next(value: number, by: 1 | -1): number;
	/** Shows a number that is not sent yet. */
	show(value: number): void;
	send(value: number): void;
}

/** `box` between its two buttons. */
export function addNudges(box: HTMLElement, name: string, act: Nudged): void {
	let value: number | undefined;
	let sending: ReturnType<typeof setTimeout> | undefined;
	const send = () => {
		if (value !== undefined && value !== act.now()) act.send(value);
		value = undefined;
	};
	const button = (sign: string, by: 1 | -1) => {
		const one = el('button', 'nudge', sign);
		one.title = `${name} ${by > 0 ? 'up' : 'down'}`;
		one.setAttribute('aria-label', one.title);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const step = () => {
			if (value === undefined) return;
			value = act.next(value, by);
			act.show(value);
		};
		const again = () => {
			step();
			timer = setTimeout(again, FAST_MS);
		};
		const end = () => {
			clearTimeout(timer);
			clearTimeout(sending);
			sending = setTimeout(send, SEND_MS);
		};
		one.addEventListener('pointerdown', (event) => {
			clearTimeout(sending);
			value ??= act.now();
			step();
			one.setPointerCapture(event.pointerId);
			timer = setTimeout(again, HOLD_MS);
		});
		one.addEventListener('pointerup', end);
		one.addEventListener('pointercancel', end);
		// A button pressed with the keyboard has no pointer.
		one.addEventListener('click', (event) => {
			if (event.detail !== 0) return;
			value ??= act.now();
			step();
			end();
		});
		return one;
	};
	box.prepend(button('-', -1));
	box.append(button('+', 1));
}
