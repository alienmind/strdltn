// What moves by itself in the devices of a Rack (the dot of a signal, the line of a picture, a pulse that sweeps), on one
// loop, which runs only while the song plays, the animations are on and one of the movers can be seen: a knob scrolled away,
// in a folded card or on a hidden page costs nothing. The drawing disposes of it when it goes.
import { Sight } from '../../ui/sight.ts';
import type { SongPlace } from '../songPlace.ts';

/** Steps a second at most: 20 steps look smooth at a third of the cost of 60. */
const FRAME_MS = 1000 / 20;

/** Puts something in its place at `cycle` of the song; `seconds` run on for what follows no song (an LFO in Hz). */
export type Move = (cycle: number, seconds: number) => void;

export class Motion {
	private readonly moves = new Map<Element, Move>();
	private readonly sight = new Sight(() => this.schedule());
	private waiting = false;
	private readonly onVisibility = () => this.schedule();

	constructor(
		private readonly cps: number,
		private readonly place: SongPlace,
		private readonly playing: boolean,
	) {
		document.addEventListener('visibilitychange', this.onVisibility);
	}

	/** The song's cycle, while it plays. */
	get cycle(): number | undefined {
		return this.playing ? this.place.now() : undefined;
	}

	/** `move` runs while `node` can be seen. */
	add(node: Element, move: Move): void {
		this.moves.set(node, move);
		this.sight.watch(node);
	}

	dispose(): void {
		this.moves.clear();
		this.sight.disconnect();
		document.removeEventListener('visibilitychange', this.onVisibility);
	}

	private schedule(): void {
		if (this.waiting || !this.playing || !this.place.animated || document.hidden || !this.sight.any()) return;
		this.waiting = true;
		// The pause keeps the rate down; the animation frame puts the step on a paint.
		setTimeout(() => requestAnimationFrame(() => this.tick()), FRAME_MS);
	}

	private tick(): void {
		this.waiting = false;
		const seconds = performance.now() / 1000;
		const cycle = this.place.now() ?? seconds * this.cps;
		for (const [node, move] of this.moves) if (this.sight.has(node)) move(cycle, seconds);
		this.schedule();
	}
}
