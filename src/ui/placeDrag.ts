// Things dragged to another place of the same view, as in Live: a clip to another cell, a scene, a part's column or strip, a
// device of a chain; with Ctrl a copy, where a view makes one. A press that stays where it began is a click. A finger that
// moves at once scrolls, so it holds the thing still until it is lifted, then drags; held on, its menu opens
// (src/web/longPress.ts), which a drag closes again.
import { closeMenu } from './menu.ts';
import { LIFT_MS } from './touch.ts';

export interface Places<P> {
	/** The place under an element. */
	placeOf(target: EventTarget | null): P | undefined;
	same(one: P, other: P): boolean;
	/** Whether there is something to drag, by the element that was pressed. */
	canDrag(place: P, target: EventTarget | null): boolean;
	/** Marks where what comes from `from` would land; nothing marks none. */
	markDrop(place: P | undefined, from: P): void;
	/** A finger holds what is there, or let go of it. */
	markLifted(place: P | undefined): void;
	/** `copy` is undefined for a finger, which has no Ctrl. */
	drop(from: P, to: P, copy: boolean | undefined): void;
}

/** Further than this a press is a drag. */
const FAR = 6;
/** This near the edge of the view a dragging finger scrolls it. */
const EDGE = 48;

export class PlaceDrag<P> {
	private from: { place: P; x: number; y: number; moved: boolean; touch: boolean; lifted: boolean } | undefined;
	private dropped = false;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly root: HTMLElement, private readonly places: Places<P>) {
		root.addEventListener('pointerdown', (event) => {
			this.dropped = false;
			this.cancel();
			const place = event.button === 0 && event.isPrimary && !event.shiftKey ? places.placeOf(event.target) : undefined;
			const touch = event.pointerType === 'touch';
			this.from = place !== undefined && places.canDrag(place, event.target) ? { place, x: event.clientX, y: event.clientY, moved: false, touch, lifted: !touch } : undefined;
			if (this.from && touch) this.timer = setTimeout(() => this.lift(), LIFT_MS);
		});
		root.addEventListener('pointermove', (event) => this.move(event));
		root.addEventListener('pointerup', (event) => this.end(event));
		root.addEventListener('pointerleave', () => this.cancel());
		root.addEventListener('pointercancel', () => this.cancel());
		// The browser scrolls with the finger unless the first move after the lift is taken from it.
		root.addEventListener('touchmove', (event) => this.from?.touch && this.from.lifted && event.cancelable && event.preventDefault(), { passive: false });
		// The click after a drag that ended in the place it began in.
		root.addEventListener('click', (event) => {
			if (this.dropped) event.stopPropagation();
			this.dropped = false;
		}, true);
	}

	private lift(): void {
		if (!this.from) return;
		this.from.lifted = true;
		this.places.markLifted(this.from.place);
	}

	private target(event: PointerEvent): P | undefined {
		return this.places.placeOf(document.elementFromPoint(event.clientX, event.clientY));
	}

	private move(event: PointerEvent): void {
		const { from } = this;
		if (!from) return;
		if (!event.buttons) return this.cancel();
		if (!from.moved && Math.hypot(event.clientX - from.x, event.clientY - from.y) < FAR) return;
		if (!from.lifted) return this.cancel();
		if (!from.moved && from.touch) closeMenu();
		// The titles are at the edge of the view: a hand that goes a little over it still drags.
		if (!from.moved && !from.touch) this.root.setPointerCapture(event.pointerId);
		from.moved = true;
		if (from.touch) this.scrollAtEdge(event);
		this.places.markDrop(this.target(event), from.place);
	}

	private scrollAtEdge({ clientX, clientY }: PointerEvent): void {
		const box = this.root.getBoundingClientRect();
		const by = (at: number, low: number, high: number) => (at < low + EDGE ? -8 : at > high - EDGE ? 8 : 0);
		this.root.scrollBy(by(clientX, box.left, box.right), by(clientY, box.top, box.bottom));
	}

	private end(event: PointerEvent): void {
		const { from } = this;
		this.cancel();
		if (!from?.moved) return;
		this.dropped = true;
		const to = this.target(event);
		if (to !== undefined && !this.places.same(to, from.place)) this.places.drop(from.place, to, from.touch ? undefined : event.ctrlKey || event.metaKey);
	}

	private cancel(): void {
		clearTimeout(this.timer);
		if (this.from?.moved) this.places.markDrop(undefined, this.from.place);
		if (this.from?.touch && this.from.lifted) this.places.markLifted(undefined);
		this.from = undefined;
	}
}
