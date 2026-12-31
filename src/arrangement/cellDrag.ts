// Clips and scenes dragged in the Session, as in Live: a clip to another cell, a scene to another place, with Ctrl a copy. A
// press that stays in its cell launches it. A finger that moves at once scrolls, so it holds the clip still until it is
// lifted, then drags; held on, its menu opens (src/web/longPress.ts), which a drag closes again.
import type { CellPlace } from '../shared/sessionBlock.ts';
import { closeMenu } from '../ui/menu.ts';
import { LIFT_MS } from '../ui/touch.ts';

export interface DraggedGrid {
	/** The cell or the scene button under an element. */
	cellOf(target: EventTarget | null): CellPlace | undefined;
	/** Whether there is something to drag. */
	canDrag(place: CellPlace): boolean;
	/** Marks where it would land; nothing marks none. */
	markDrop(place: CellPlace | undefined): void;
	/** A finger holds what is there, or let go of it. */
	markLifted(place: CellPlace | undefined): void;
	/** `copy` is undefined for a finger, which has no Ctrl. */
	drop(from: CellPlace, to: CellPlace, copy: boolean | undefined): void;
}

/** Further than this a press is a drag. */
const FAR = 6;
/** This near the edge of the grid a dragging finger scrolls it. */
const EDGE = 48;

export class CellDrag {
	private from: { place: CellPlace; x: number; y: number; moved: boolean; touch: boolean; lifted: boolean } | undefined;
	private dropped = false;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly root: HTMLElement, private readonly grid: DraggedGrid) {
		root.addEventListener('pointerdown', (event) => {
			this.dropped = false;
			this.cancel();
			const place = event.button === 0 && event.isPrimary && !event.shiftKey ? grid.cellOf(event.target) : undefined;
			const touch = event.pointerType === 'touch';
			this.from = place && grid.canDrag(place) ? { place, x: event.clientX, y: event.clientY, moved: false, touch, lifted: !touch } : undefined;
			if (this.from && touch) this.timer = setTimeout(() => this.lift(), LIFT_MS);
		});
		root.addEventListener('pointermove', (event) => this.move(event));
		root.addEventListener('pointerup', (event) => this.end(event));
		root.addEventListener('pointerleave', () => this.cancel());
		root.addEventListener('pointercancel', () => this.cancel());
		// The browser scrolls with the finger unless the first move after the lift is taken from it.
		root.addEventListener('touchmove', (event) => this.from?.touch && this.from.lifted && event.cancelable && event.preventDefault(), { passive: false });
		// The click after a drag that ended in the cell it began in.
		root.addEventListener('click', (event) => {
			if (this.dropped) event.stopPropagation();
			this.dropped = false;
		}, true);
	}

	private lift(): void {
		if (!this.from) return;
		this.from.lifted = true;
		this.grid.markLifted(this.from.place);
	}

	private target(event: PointerEvent): CellPlace | undefined {
		return this.grid.cellOf(document.elementFromPoint(event.clientX, event.clientY));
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
		this.grid.markDrop(this.target(event));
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
		if (to && (to.row !== from.place.row || to.column !== from.place.column)) this.grid.drop(from.place, to, from.touch ? undefined : event.ctrlKey || event.metaKey);
	}

	private cancel(): void {
		clearTimeout(this.timer);
		if (this.from?.moved) this.grid.markDrop(undefined);
		if (this.from?.touch && this.from.lifted) this.grid.markLifted(undefined);
		this.from = undefined;
	}
}
