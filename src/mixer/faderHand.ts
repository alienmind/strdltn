// How a hand moves a fader of the Faders view, as it turns a knob (src/ui/knob.ts): a drag with Shift for fine, the wheel,
// a double click for the default. A press beside the handle takes it there; a press on the handle does not move it. A finger
// takes the fader anywhere on its meter, up or down, since the lane is narrower than a finger; sideways it scrolls the view.
import { fineFactor, fromNorm, type KnobRange, nudge, toNorm } from '../shared/knobMath.ts';

/** The height of the handle: the travel of a range input is its height less this. */
const THUMB = 12;
/** A finger holds the fader after this many pixels up or down: less is a tap, or the start of a scroll sideways. */
const FINGER_START = 5;
const WHEEL_QUIET_MS = 400;

export interface FaderHand {
	range: KnobRange;
	/** What a double click puts back. None: the double click does nothing. */
	def?: number | undefined;
	/** The hand has the fader (true) or let it go: a new model waits, so the fader is not drawn away. */
	hold(on: boolean): void;
}

export function attachFaderHand(box: HTMLElement, input: HTMLInputElement, { range, def, hold }: FaderHand): void {
	const current = () => Number(input.value);
	const move = (value: number) => {
		if (value === current()) return;
		input.value = String(value);
		input.dispatchEvent(new Event('input'));
	};
	const travel = () => Math.max(1, input.getBoundingClientRect().height - THUMB);
	/** Where the pointer is on the travel, 0 at the bottom to 1. */
	const place = (y: number) => (input.getBoundingClientRect().bottom - THUMB / 2 - y) / travel();

	box.addEventListener('pointerdown', (event) => {
		const finger = event.pointerType === 'touch';
		const on = event.target as Element;
		if (event.button !== 0 || !(on === input || (finger && on.closest('.meter-well, .sub-well')))) return;
		let norm = toNorm(range, current());
		let last = event.clientY;
		let held = !finger;
		const grab = () => {
			held = true;
			hold(true);
			box.setPointerCapture(event.pointerId);
		};
		if (!finger) {
			grab();
			if (Math.abs(place(last) - norm) * travel() > THUMB / 2) {
				norm = Math.max(0, Math.min(1, place(last)));
				move(fromNorm(range, norm));
			}
		}
		const moved = (ev: PointerEvent) => {
			if (!held) {
				if (Math.abs(ev.clientY - last) < FINGER_START) return;
				grab();
				last = ev.clientY;
			}
			norm = Math.max(0, Math.min(1, norm + ((last - ev.clientY) / travel()) * (ev.shiftKey ? fineFactor(range) : 1)));
			last = ev.clientY;
			move(fromNorm(range, norm));
		};
		const end = () => {
			box.removeEventListener('pointermove', moved);
			box.removeEventListener('pointerup', end);
			box.removeEventListener('pointercancel', end);
			if (held) hold(false);
		};
		box.addEventListener('pointermove', moved);
		box.addEventListener('pointerup', end);
		box.addEventListener('pointercancel', end);
	});
	// The browser's own drag of a range input would move it a second time. It gives the focus too, so that is done here.
	input.addEventListener('mousedown', (event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		input.focus({ preventScroll: true });
	});
	input.addEventListener('dblclick', () => def !== undefined && move(fromNorm(range, toNorm(range, def))));
	attachWheel(box, range, current, move, hold);
}

/** A notch moves the value; the strips scroll sideways with a wheel that goes sideways. */
function attachWheel(box: HTMLElement, range: KnobRange, current: () => number, move: (value: number) => void, hold: (on: boolean) => void): void {
	let quiet: ReturnType<typeof setTimeout> | undefined;
	box.addEventListener(
		'wheel',
		(event) => {
			// With Shift the browser turns the wheel sideways.
			const way = event.shiftKey ? event.deltaY || event.deltaX : event.deltaY;
			if (!way || (!event.shiftKey && Math.abs(event.deltaX) > Math.abs(way))) return;
			event.preventDefault();
			if (quiet === undefined) hold(true);
			clearTimeout(quiet);
			quiet = setTimeout(() => {
				quiet = undefined;
				hold(false);
			}, WHEEL_QUIET_MS);
			move(nudge(range, current(), way < 0 ? 1 : -1, event.shiftKey ? 0.005 : 0.025));
		},
		{ passive: false },
	);
}
