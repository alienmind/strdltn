// A number field a hand can move: the wheel over it and a drag up or down, finer with Shift. A click still puts the cursor in
// it to type.
import { DRAG_STEP_PX } from '../shared/numberStep.ts';

/** `move` changes the number by `count` steps. */
export function moveByHand(input: HTMLInputElement, move: (count: number, fine: boolean) => void): void {
	input.classList.add('by-hand');
	input.addEventListener(
		'wheel',
		(event) => {
			// Shift turns the wheel sideways in some browsers.
			const way = event.deltaY || event.deltaX;
			event.preventDefault();
			if (way) move(way < 0 ? 1 : -1, event.shiftKey);
		},
		{ passive: false },
	);
	input.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		// The cursor goes into the field on release, and only when it was a click: a press that selects text cannot drag.
		if (document.activeElement !== input) event.preventDefault();
		let from = event.clientY;
		let dragged = false;
		input.setPointerCapture(event.pointerId);
		const drag = (at: PointerEvent) => {
			const count = Math.trunc((from - at.clientY) / DRAG_STEP_PX);
			if (!count) return;
			dragged = true;
			from -= count * DRAG_STEP_PX;
			move(count, at.shiftKey);
		};
		const end = () => {
			input.removeEventListener('pointermove', drag);
			input.removeEventListener('pointerup', end);
			input.removeEventListener('pointercancel', end);
			if (dragged || document.activeElement === input) return;
			input.focus();
			input.select();
		};
		input.addEventListener('pointermove', drag);
		input.addEventListener('pointerup', end);
		input.addEventListener('pointercancel', end);
	});
	// The press that would focus the field and select in it comes as a mouse event of its own.
	input.addEventListener('mousedown', (event) => {
		if (document.activeElement !== input) event.preventDefault();
	});
}
