// A part's chain as short pieces of its code, for the one row a folded Rack shows: `note("c3 e3") . s("sawtooth") .
// lpf(800)`. Each piece names the card that holds it, so a click on it can open the Rack on that device.
//
// To change the behavior, add a case to summary.test.ts first.
import type { RackCard } from './types.ts';

export interface ChainPiece {
	/** The call's name, or what the chain starts from when that is not a call. */
	name: string;
	/** The code of the piece, cut to `name(...)` when it is long. */
	text: string;
	/** The whole code of the piece, for its tooltip. */
	full: string;
	/** The id of the card that holds the piece. */
	card: string;
	/** The call is in a comment: its card is switched off. */
	bypassed: boolean;
}

/** A piece longer than this shows as `name(...)`: the row is for finding a device, not for reading its arguments. */
const MAX_PIECE = 28;

function shorten(name: string, full: string): string {
	const oneLine = full.replace(/\s+/g, ' ');
	if (oneLine.length <= MAX_PIECE) return oneLine;
	return oneLine.startsWith(`${name}(`) ? `${name}(...)` : `${oneLine.slice(0, MAX_PIECE - 3)}...`;
}

/** The pieces of a part in the order of the code: what it starts from, then each call of its chain. */
export function chainPieces(code: string, cards: readonly RackCard[]): ChainPiece[] {
	const pieces: { at: number; piece: ChainPiece }[] = [];
	for (const card of cards) {
		const root = card.id === 'source' ? card.params[0] : undefined;
		if (root?.from !== undefined && root.to !== undefined) {
			const full = code.slice(root.from, root.to);
			pieces.push({ at: root.from, piece: { name: root.name, text: shorten(root.name, full), full, card: card.id, bypassed: false } });
		}
		for (const call of card.calls) {
			// A call's range starts at its dot.
			const full = code.slice(call.from, call.to).replace(/^\s*\.\s*/, '');
			pieces.push({ at: call.from, piece: { name: call.name, text: shorten(call.name, full), full, card: card.id, bypassed: card.bypassed } });
		}
	}
	return pieces.sort((a, b) => a.at - b.at).map(({ piece }) => piece);
}
