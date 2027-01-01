// Back on a phone, by its button or a swipe from the edge: it closes what is open over the view, then goes to the view
// before, and only then leaves the page. What counts as a step is in src/shared/backStack.ts.
import { BackStack, type Undo } from '../shared/backStack';
import { type Layer, LAYER } from '../ui/layer';

/**
 * How long a step that went by itself keeps its entry. The touch that starts a swipe can close a menu too: going back
 * before the swipe has ended would be one Back too many.
 */
const SETTLE_MS = 800;

const depthOf = (state: unknown): number => {
	const depth = (state as { strdltnDepth?: unknown } | null)?.strdltnDepth;
	return typeof depth === 'number' ? depth : 0;
};

export class Back {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private finger = false;
	private readonly stack: BackStack;

	/** `active`: false on a large page, where Back belongs to the browser. */
	constructor(private readonly active: () => boolean) {
		this.stack = new BackStack(
			{
				push: (depth) => history.pushState({ strdltnDepth: depth }, ''),
				go: (by) => history.go(by),
				later: () => this.later(),
			},
			depthOf(history.state),
		);
		window.addEventListener('popstate', ({ state }) => this.stack.arrived(depthOf(state)));
		document.addEventListener(LAYER, (event) => {
			const layer = (event as CustomEvent<Layer>).detail;
			if (active()) layer.gone = this.stack.add(() => layer.close());
		});
		for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const)
			window.addEventListener(type, () => {
				this.finger = type === 'pointerdown';
				if (this.timer) this.later();
			}, true);
	}

	/** A step of the page itself. The function it gives back takes it out. */
	step(undo: Undo): () => void {
		return this.active() ? this.stack.add(undo) : () => undefined;
	}

	private later(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			this.timer = undefined;
			if (this.finger) this.later();
			else this.stack.settle();
		}, SETTLE_MS);
	}
}
