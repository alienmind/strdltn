// The page side of the Rack's component library: what a component is, and what its Rack lends it while it draws.
import type { FromDevices, RackPageState, RackView } from '../../shared/devices.ts';
import type { PartHit } from '../../shared/rack/hits.ts';
import type { LensData } from '../../shared/rack/lens.ts';
import type { Move } from './motion.ts';
import type { RackCard, RackChange, RackParam } from '../../shared/rack/types.ts';

/** The song's cycles a second; Strudel's default 0.5 from a host that does not say. */
export const songCps = (view: RackView): number => (view.cps && view.cps > 0 ? view.cps : 0.5);

/** The notes around a card's call. No `data`: the engine has not said. `waiting`: the song changed and is not evaluated yet. */
export interface LensView {
	data?: LensData;
	waiting: boolean;
}

/** What a component gets from the Rack it draws in: the generic pieces, and hooks into this drawing's life. */
export interface RackContext {
	readonly view: RackView;
	post(message: FromDevices): void;
	/** A card drawn the generic way: its head (power LED, title) and a knob or a text per param. */
	card(card: RackCard): HTMLElement;
	/** `fn` runs when a knob moves: in the hand (before a plain number is written), a slider moved elsewhere, or a signal runs. */
	onMove(fn: (card: RackCard, param: RackParam, value: number) => void): void;
	/** `fn` gets the part's spectrum and wave form while the Rack can be seen. */
	onSpectrum(fn: (bins: number[], wave: number[]) => void): void;
	/** `fn` gets each note of the part at the moment it is heard, while the Rack can be seen. */
	onHit(fn: (hit: PartHit) => void): void;
	/** `fn` gets what the call of the card did to the notes: at once when it is known, and each time the engine says it again. */
	onLens(card: string, fn: (view: LensView) => void): void;
	/** `move` runs a few times a second while the song plays and `node` can be seen: a line, a wave that moves by itself. */
	onMotion(node: Element, move: Move): void;
	/** `fn` runs when the drawing is thrown away (a redraw, the Rack gone). */
	onDispose(fn: () => void): void;
	/** `fn` adds to the page's report for the integration test. */
	onReport(fn: () => Partial<RackPageState>): void;
	/** A gesture holds a control: new cards from the host wait until it is let go. */
	hold(): void;
	/** A wheel notch on a plain number: written once the notches stop. */
	wheel(change: RackChange): void;
	/** The place of the part's firmware panel goes right after `node`, once the Rack has placed it. */
	instrumentAfter(node: HTMLElement): void;
}

/**
 * A component of the Rack's page, in a file named after the method it stands for (`lpf.ts`). It draws the cards of
 * the kinds it claims, the cards that lead the chain (what the part plays: Notes, Sequence, Drum Rack), or a button of
 * the Rack's head. A card no
 * component claims is drawn by generic.ts. The model's side (which calls make one card) is src/shared/rack/components/.
 */
export interface RackComponent {
	readonly method: string;
	/** The card kinds it draws (`RackCard.kind`). */
	readonly claims: readonly string[];
	/** The nodes for a claimed card, in its place; none to leave the place to an earlier card's node. */
	draw?(card: RackCard, ctx: RackContext): HTMLElement[];
	/** Cards before the chain, from what the part plays (`view.generator`, `view.drums`). */
	lead?(ctx: RackContext): HTMLElement[];
	/** A button of the Rack's head. */
	head?(ctx: RackContext): HTMLElement;
}
