// The hand on a virtual Push: a pointer on a button, a pad or a knob, as the bytes the device sends for it.
export type Send = (messages: number[][]) => void;

const DOWN = 127;
/** A pointer has no touch: as hard as Accent. */
const VELOCITY = 127;
/** Pixels of a drag for one step of an encoder, whose whole turn has 210. */
const DRAG = 2;
/** Of a drag and of a wheel's notch for one entry of the jog wheel. */
const JOG_DRAG = 14;
const NOTCH = 100;
const ENCODER_NOTCH = 4;

const control = (controller: number, value: number) => [0xb0, controller, value & 127];
const note = (pad: number, on: boolean) => [0x90, pad, on ? VELOCITY : 0];

/** Down while the pointer is. The other mouse button keeps it down until the next click, for the ones held with another. */
export function asButton(node: Element, controller: number, send: Send): void {
	let kept = false;
	const set = (on: boolean) => {
		node.classList.toggle('down', on);
		send([control(controller, on ? DOWN : 0)]);
	};
	node.addEventListener('contextmenu', (event) => event.preventDefault());
	onPress(node, (event) => {
		if (kept) {
			kept = false;
			set(false);
			return undefined;
		}
		set(true);
		kept = event.button === 2;
		return kept ? undefined : () => set(false);
	});
}

export function asPad(node: Element, pad: number, send: Send): void {
	onPress(node, () => {
		node.classList.add('down');
		send([note(pad, true)]);
		return () => {
			node.classList.remove('down');
			send([note(pad, false)]);
		};
	});
}

/** An encoder: a drag up or to the right, or the wheel. `turned`: by how many steps, for the mark on its cap. */
export function asEncoder(node: Element, { controller, touch }: { controller: number; touch?: number }, send: Send, turned: (steps: number) => void): void {
	const finger = (on: boolean) => touch !== undefined && send([note(touch, on)]);
	const turn = (steps: number) => {
		if (!steps) return;
		turned(steps);
		// A message holds 63 steps to the right at most.
		for (let left = steps; left; left -= Math.sign(left) * Math.min(63, Math.abs(left))) send([control(controller, Math.sign(left) * Math.min(63, Math.abs(left)))]);
	};
	dragged(node, DRAG, finger, turn);
	// Up is more, as on every knob here.
	onWheel(node, (notches) => turn(Math.round(-notches * ENCODER_NOTCH)));
}

/** The jog wheel: a drag or the wheel turns it, a click presses it, and its left edge is the push to the left. */
export function asJog(node: Element, { controller, press }: { controller: number; press: number }, send: Send, turned: (steps: number) => void): void {
	const turn = (steps: number) => {
		turned(steps);
		for (let i = 0; i < Math.abs(steps); i++) send([control(controller, Math.sign(steps))]);
	};
	let moved = false;
	dragged(node, JOG_DRAG, (on) => void (on && (moved = false)), (steps) => {
		if (steps) moved = true;
		turn(steps);
	});
	node.addEventListener('click', () => void (moved || send([control(press, DOWN), control(press, 0)])));
	onWheel(node, (notches) => turn(Math.sign(notches) * Math.max(1, Math.round(Math.abs(notches)))));
}

/** `down` gives back what the release does. */
function onPress(node: Element, down: (event: PointerEvent) => (() => void) | undefined): void {
	node.addEventListener('pointerdown', (event) => {
		if (!(event instanceof PointerEvent)) return;
		event.preventDefault();
		const up = down(event);
		if (!up) return;
		const end = (other: Event) => {
			if (!(other instanceof PointerEvent) || other.pointerId !== event.pointerId) return;
			window.removeEventListener('pointerup', end);
			window.removeEventListener('pointercancel', end);
			up();
		};
		window.addEventListener('pointerup', end);
		window.addEventListener('pointercancel', end);
	});
}

function dragged(node: Element, pixels: number, finger: (on: boolean) => unknown, turn: (steps: number) => void): void {
	onPress(node, (start) => {
		finger(true);
		let done = 0;
		const move = (event: PointerEvent) => {
			if (event.pointerId !== start.pointerId) return;
			const all = Math.trunc((event.clientX - start.clientX - (event.clientY - start.clientY)) / pixels);
			turn(all - done);
			done = all;
		};
		window.addEventListener('pointermove', move);
		return () => {
			window.removeEventListener('pointermove', move);
			finger(false);
		};
	});
}

/** Positive is down. A touchpad sends many small moves: they add up to a notch. */
function onWheel(node: Element, turn: (notches: number) => void): void {
	let rest = 0;
	node.addEventListener('wheel', (event) => {
		if (!(event instanceof WheelEvent)) return;
		event.preventDefault();
		rest += (Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX) / NOTCH;
		const now = Math.trunc(rest * 4) / 4;
		if (Math.abs(now) < 0.25) return;
		rest -= now;
		turn(now);
	}, { passive: false });
}
