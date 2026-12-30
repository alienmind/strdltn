// Fingers on the timeline: one scrolls it, two zoom it, and a tap is a click. What is picked can be dragged at once, and
// anything else after the finger held it still, so a finger that scrolls never moves a clip by mistake.
import { LIFT_MS } from '../ui/touch.ts';

/** Further than this a press is no tap any more. */
const STILL = 8;

export interface TouchActions {
	/** Whether a press here takes hold of what is picked: then the pane's own drag has the finger. */
	holds(event: PointerEvent): boolean;
	scroll(dx: number, dy: number): void;
	/** `x`: the page's x between the two fingers. */
	zoom(factor: number, x: number): void;
	/** A tap: a press and a release at one place. */
	tap(event: PointerEvent): void;
	/** A finger held still: true when it took hold of something, and the pane's own drag has it from now on. */
	lift(event: PointerEvent): boolean;
}

export class TouchPan {
	private readonly fingers = new Map<number, { x: number; y: number }>();
	private moved = false;
	private from = { x: 0, y: 0 };
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly actions: TouchActions) {}

	/** True when the finger is ours. */
	down(event: PointerEvent): boolean {
		if (event.pointerType !== 'touch') return false;
		const { pointerId, clientX: x, clientY: y } = event;
		if (!this.fingers.size && this.actions.holds(event)) return false;
		if (!this.fingers.size) {
			this.moved = false;
			this.from = { x, y };
			clearTimeout(this.timer);
			this.timer = setTimeout(() => this.fingers.size === 1 && !this.moved && this.actions.lift(event) && this.fingers.delete(pointerId), LIFT_MS);
		} else this.moved = true;
		this.fingers.set(pointerId, { x, y });
		return true;
	}

	move(event: PointerEvent): boolean {
		const was = this.fingers.get(event.pointerId);
		if (!was) return false;
		const now = { x: event.clientX, y: event.clientY };
		if (!this.moved && Math.hypot(now.x - this.from.x, now.y - this.from.y) < STILL) return true;
		this.moved = true;
		const other = [...this.fingers].find(([id]) => id !== event.pointerId)?.[1];
		this.fingers.set(event.pointerId, now);
		if (!other) this.actions.scroll(was.x - now.x, was.y - now.y);
		else {
			const [before, after] = [Math.abs(was.x - other.x), Math.abs(now.x - other.x)];
			// Two fingers one above the other say nothing about the time.
			if (before > 20 && after > 20) this.actions.zoom(after / before, (now.x + other.x) / 2);
		}
		return true;
	}

	/** `cancelled`: a menu or the system took the finger. */
	up(event: PointerEvent, cancelled = false): boolean {
		if (!this.fingers.delete(event.pointerId)) return false;
		clearTimeout(this.timer);
		if (!this.moved && !cancelled) this.actions.tap(event);
		return true;
	}
}
