// Back, by the arrow of the place line, the button of the browser or a phone, or a swipe from the edge: it closes what is
// open over the view, then goes to the view before, and only then leaves the page. What counts as a step is in
// src/shared/backStack.ts. It also knows what is open over each part of the page, for the place line.
import { BackStack, type Undo } from '../shared/backStack';
import { type Layer, LAYER, LAYER_NAMED } from '../ui/layer';

/**
 * How long a step that went by itself keeps its entry. The touch that starts a swipe can close a menu too: going back
 * before the swipe has ended would be one Back too many.
 */
const SETTLE_MS = 800;

const depthOf = (state: unknown): number => {
	const depth = (state as { strdltnDepth?: unknown } | null)?.strdltnDepth;
	return typeof depth === 'number' ? depth : 0;
};

/** A named layer, and the part of the page it lies over. */
export interface OpenLayer {
	title: string;
	over: string;
	close(): void;
}

export class Back {
	private timer: ReturnType<typeof setTimeout> | undefined;
	private finger = false;
	/** The steps there were when the press began that is now a click. */
	private pressed = 0;
	private readonly stack: BackStack;
	private layers: { layer: Layer; over: string }[] = [];
	private readonly listeners = new Set<() => void>();
	/** Runs before something opens: a change of view that still waits is a step before it. */
	opening: () => void = () => undefined;

	/** `small`: one part fills the page, as on a phone. There Back closes a menu too. */
	constructor(
		private readonly small: () => boolean,
		/** The part that is in sight. */
		private readonly part: () => string,
	) {
		this.stack = new BackStack(
			{
				push: (depth) => history.pushState({ strdltnDepth: depth }, ''),
				go: (by) => history.go(by),
				later: () => this.later(),
			},
			depthOf(history.state),
		);
		window.addEventListener('popstate', ({ state }) => {
			// A new entry, by a link with a song: nobody went back.
			if (state === null && location.hash) return this.stack.stray();
			this.stack.arrived(depthOf(state));
			this.changed();
		});
		document.addEventListener(LAYER, (event) => this.opened((event as CustomEvent<Layer>).detail));
		document.addEventListener(LAYER_NAMED, () => this.changed());
		for (const type of ['pointerdown', 'pointerup', 'pointercancel'] as const)
			window.addEventListener(type, () => {
				this.finger = type === 'pointerdown';
				if (this.finger) this.pressed = this.stack.size;
				if (this.timer) this.later();
			}, true);
		window.addEventListener('click', () => (this.pressed = 0));
	}

	/** Runs `listener` when a step or a layer came or went. */
	watch(listener: () => void): void {
		this.listeners.add(listener);
	}

	private changed(): void {
		for (const listener of this.listeners) listener();
	}

	/** There is a way back that does not leave the page. */
	get possible(): boolean {
		return this.stack.size > 0;
	}

	/** One step back. The press of this click may have closed a menu: then that was the step. */
	up(): void {
		if (this.stack.size < this.pressed) return;
		this.stack.undo();
		this.changed();
	}

	/** What is open over `part`, from the bottom. */
	over(part: string): OpenLayer[] {
		return this.layers.flatMap(({ layer, over }) => (layer.title && over === part ? [{ title: layer.title(), over, close: () => void layer.close() }] : []));
	}

	/** A step of the page itself. The function it gives back takes it out. */
	step(undo: Undo): () => void {
		const gone = this.stack.add(undo);
		this.changed();
		return gone;
	}

	private opened(layer: Layer): void {
		if (!this.small() && !layer.title) return;
		this.opening();
		const entry = { layer, over: layer.over ?? this.part() };
		const gone = this.stack.add(() => layer.close());
		layer.gone = () => {
			gone();
			this.layers = this.layers.filter((one) => one !== entry);
			this.changed();
		};
		this.layers.push(entry);
		this.changed();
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
