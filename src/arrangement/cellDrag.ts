// Clips and scenes dragged in the Session with the mouse, as in Live: a clip to another cell, a scene to another place, with
// Ctrl a copy. A press that stays in its cell launches it, as before.
import type { CellPlace } from '../shared/sessionBlock.ts';

export interface DraggedGrid {
	/** The cell or the scene button under an element. */
	cellOf(target: EventTarget | null): CellPlace | undefined;
	/** Whether there is something to drag. */
	canDrag(place: CellPlace): boolean;
	/** Marks where it would land; nothing marks none. */
	markDrop(place: CellPlace | undefined): void;
	drop(from: CellPlace, to: CellPlace, copy: boolean): void;
}

/** Further than this a press is a drag. */
const FAR = 6;

export class CellDrag {
	private from: { place: CellPlace; x: number; y: number; moved: boolean } | undefined;
	private dropped = false;

	constructor(root: HTMLElement, private readonly grid: DraggedGrid) {
		root.addEventListener('pointerdown', (event) => {
			this.dropped = false;
			const place = event.button === 0 && event.pointerType !== 'touch' && !event.shiftKey ? grid.cellOf(event.target) : undefined;
			this.from = place && grid.canDrag(place) ? { place, x: event.clientX, y: event.clientY, moved: false } : undefined;
		});
		root.addEventListener('pointermove', (event) => this.move(event));
		root.addEventListener('pointerup', (event) => this.end(event));
		root.addEventListener('pointerleave', () => this.cancel());
		// The click after a drag that ended in the cell it began in.
		root.addEventListener('click', (event) => {
			if (this.dropped) event.stopPropagation();
			this.dropped = false;
		}, true);
	}

	private target(event: PointerEvent): CellPlace | undefined {
		return this.grid.cellOf(document.elementFromPoint(event.clientX, event.clientY));
	}

	private move(event: PointerEvent): void {
		const { from } = this;
		if (!from) return;
		if (!event.buttons) return this.cancel();
		if (!from.moved && Math.hypot(event.clientX - from.x, event.clientY - from.y) < FAR) return;
		from.moved = true;
		this.grid.markDrop(this.target(event));
	}

	private end(event: PointerEvent): void {
		const { from } = this;
		this.cancel();
		if (!from?.moved) return;
		this.dropped = true;
		const to = this.target(event);
		if (to && (to.row !== from.place.row || to.column !== from.place.column)) this.grid.drop(from.place, to, event.ctrlKey || event.metaKey);
	}

	private cancel(): void {
		if (this.from?.moved) this.grid.markDrop(undefined);
		this.from = undefined;
	}
}
