// What a finger needs beside the pointer events that a mouse and a finger share.

/** Whether the main pointer is a finger: targets are larger there and nothing depends on a hover. */
export const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;

/** Two taps within this time are a double tap. */
export const DOUBLE_MS = 300;

/** A finger held still this long lifts what is under it, so it can be dragged; the menu of a long press comes later. */
export const LIFT_MS = 280;

/**
 * A finger that starts on a handle of `element` holds it; one that starts beside a handle scrolls, as everywhere. The
 * browser decides at the start of the touch, so `touch-action` in the CSS cannot say it: a canvas has its handles inside.
 */
export function holdTouch(element: HTMLElement, onHandle: (point: { clientX: number; clientY: number }) => boolean): void {
	element.addEventListener(
		'touchstart',
		(event) => {
			const touch = event.touches[0];
			if (event.touches.length === 1 && touch && onHandle(touch)) event.preventDefault();
		},
		{ passive: false },
	);
}
