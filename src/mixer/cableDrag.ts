// The duck cables of the Faders view in the hand: a drag from a strip's out jack to another strip writes a duck of its
// orbit, a cable pulled off a strip and dropped on nothing removes it, one dropped where it came from changes nothing.
// The strips light green where a drop is taken and red where it is refused, by the same rules the host edits by.
import type { MixerModel } from '../shared/chains.ts';
import { el } from '../ui/dom.ts';
import type { CableLayer, CableSpec } from './cables.ts';
import { post } from './dom.ts';

/** What the drag needs of the page: the model drawn, whether the code parses, and that a gesture holds the redraws. */
export interface CablePage {
	model(): MixerModel | undefined;
	error(): string | undefined;
	hold(): void;
}

/**
 * The cable in the hand. `pulled`: a cable taken off its strip, which is hidden while it is held and leaves its orbit
 * when dropped on nothing. The loose end is `ghost`, a marker under the pointer, so the cable layer draws it like any cable.
 */
interface Held {
	from: number;
	pulled?: { orbit: number; to: number };
	ghost: HTMLElement;
	over?: number;
	ok: boolean;
}

export class CableDrag {
	private outJacks: HTMLElement[] = [];
	private specs: CableSpec[] = [];
	private held: Held | undefined;
	private readonly onMove = (event: PointerEvent) => this.move(event);

	constructor(
		private readonly strips: HTMLElement,
		private readonly cables: CableLayer,
		private readonly page: CablePage,
	) {}

	/** The key of a duck cable: the names of its two parts and its orbit. */
	key(from: number, to: number, orbit: number): string {
		const chains = this.page.model()?.chains;
		return `${chains?.[from]?.name}>${chains?.[to]?.name}@${orbit}`;
	}

	/** The cables of a new drawing, from the out jacks of its strips. */
	set(outJacks: HTMLElement[], specs: CableSpec[]): void {
		this.outJacks = outJacks;
		this.specs = specs;
		this.draw();
	}

	get drawn(): readonly CableSpec[] {
		return this.specs;
	}

	/** The cables of the model, without the one in the hand, and the one in the hand. */
	private draw(): void {
		const held = this.held;
		const hidden = held?.pulled && this.key(held.from, held.pulled.to, held.pulled.orbit);
		const specs = this.specs.filter((spec) => spec.key !== hidden);
		const jack = held && this.outJacks[held.from];
		if (held && jack) specs.push({ key: 'drag', from: jack, to: held.ghost, kind: 'drag' });
		this.cables.set(specs);
	}

	/** Whether the strip of `to` takes a cable from `from`, by the same rules the host edits by. */
	private accepts(from: number, to: number): boolean {
		const model = this.page.model();
		const ducker = model?.chains[from];
		const target = model?.chains[to];
		return !!ducker && !!target && from !== to && !ducker.duckUnknown && target.orbit !== undefined;
	}

	start(event: PointerEvent, from: number, pulled?: { orbit: number; to: number }): void {
		// Hidden cables offer no drag: a cable in the hand would be the only one drawn. The jack says so (jackHint).
		if (event.button !== 0 || !this.cables.shown || !this.page.model() || this.page.error()) return;
		event.preventDefault();
		event.stopPropagation();
		this.held = { from, pulled, ghost: this.strips.appendChild(el('div', 'ghost')), ok: false };
		// Redraws of the model wait until the cable is dropped, as they do for a fader.
		this.page.hold();
		this.move(event);
		window.addEventListener('pointermove', this.onMove);
		window.addEventListener('pointerup', () => this.end(), { once: true });
	}

	private move(event: PointerEvent): void {
		const held = this.held;
		if (!held) return;
		const strips = this.strips;
		const box = strips.getBoundingClientRect();
		held.ghost.style.left = `${event.clientX - box.left + strips.scrollLeft}px`;
		held.ghost.style.top = `${event.clientY - box.top + strips.scrollTop}px`;
		const strip = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.strip[data-chain]');
		held.over = strip ? Number(strip.dataset.chain) : undefined;
		held.ok = held.over !== undefined && this.accepts(held.from, held.over);
		this.unmark();
		// Red on any strip that refuses, the strip of the jack itself too. Neutral only where a
		// pulled cable came from: dropping it there puts it back as it was.
		const back = held.pulled !== undefined && held.over === held.pulled.to;
		if (strip && !back) strip.classList.add(held.ok ? 'drop-ok' : 'drop-refused');
		strips.classList.toggle('refusing', !!strip && !back && !held.ok);
		this.draw();
	}

	private unmark(): void {
		this.strips.querySelectorAll('.drop-ok, .drop-refused').forEach((node) => node.classList.remove('drop-ok', 'drop-refused'));
	}

	private end(): void {
		window.removeEventListener('pointermove', this.onMove);
		const done = this.held;
		this.held = undefined;
		done?.ghost.remove();
		this.unmark();
		this.strips.classList.remove('refusing');
		if (done) {
			const back = done.pulled && done.over === done.pulled.to;
			if (done.over !== undefined && done.ok && !back) post({ type: 'duck', from: done.from, to: done.over, move: done.pulled?.orbit });
			else if (done.over === undefined && done.pulled) post({ type: 'unduck', from: done.from, orbit: done.pulled.orbit });
		}
		this.draw();
	}
}
