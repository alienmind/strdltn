// One device of a part for another, as one edit: its calls go out and the new ones come in at the place they had, which is
// heard for the pattern effects.
import { singleEdit } from '../clipEdit.ts';
import type { Edits } from '../chains.ts';
import type { TextEdit } from '../clip.ts';
import { rackRemoveEdits } from './edits.ts';
import type { Signature } from './types.ts';

const edited = (code: string, edits: readonly TextEdit[]): string => [...edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);

/** `card`: the device that goes; without one the new one comes besides. `add`: what the + writes for the new device into a code. */
export function rackSwapEdits(code: string, chain: number, card: string | undefined, add: (code: string) => Edits, signatures: readonly Signature[] = []): Edits {
	if (card === undefined) return add(code);
	const out = rackRemoveEdits(code, chain, card, [...signatures]);
	if ('refused' in out) return out;
	const without = edited(code, out.edits);
	const came = add(without);
	if ('refused' in came) return came;
	const at = Math.min(...out.edits.map(({ from }) => from));
	const [only] = came.edits;
	// A call by itself can stand where the old one stood; a send or a line elsewhere goes where the + puts it.
	const moved = came.edits.length === 1 && only && only.from === only.to && /^\s*\./.test(only.insert) && at <= only.from;
	return { edits: [singleEdit(code, edited(without, moved ? [{ from: at, to: at, insert: only.insert.trim() }] : came.edits))] };
}
