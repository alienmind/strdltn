// The Faders turned around, as a rack seen from behind: the strips turn on their vertical axis until they are edge on,
// the other side is built while nothing can be seen of it, and they turn on to face the front again. So neither side
// is ever drawn mirrored, and each part keeps its place.

const HALF_MS = 220;
const at = (degrees: number) => ({ transform: `perspective(1800px) rotateY(${degrees}deg)` });

export class Turn {
	private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
	/** Builds the other side. Set while the strips turn away. */
	private swap: (() => void) | undefined;

	constructor(private readonly element: HTMLElement) {}

	/** Turns to the back or to the front; `swap` builds that side. Asked again on the way, the last one asked for counts. */
	to(back: boolean, swap: () => void): void {
		// A page nobody sees has no animation frames: the turn would never reach its middle.
		if (this.still.matches || document.hidden) return swap();
		const turning = !!this.swap;
		this.swap = swap;
		if (turning) return;
		const way = back ? 1 : -1;
		const middle = () => {
			const build = this.swap;
			this.swap = undefined;
			build?.();
			this.element.animate([at(-90 * way), at(0)], { duration: HALF_MS, easing: 'ease-out' });
		};
		this.element.animate([at(0), at(90 * way)], { duration: HALF_MS, easing: 'ease-in' }).finished.then(middle, middle);
	}
}
