// Map mode of the Rack: a knob of a card mapped to a CC of a MIDI controller, as one edit. A knob on a slider gets
// `.knob(cc)` (knob.ts); a knob on a plain number is pinned as a slider and mapped in the same edit, so one undo takes
// both back.
//
// To change the behavior, add a case to rackMap.test.ts first.
import { type Edits, readChains } from './chains.ts';
import { hasKnobSnippet, KNOB_SNIPPET, knobEdits, snippetPlace } from './knob.ts';
import { sortEdits } from './marks.ts';
import { rackPinEdits } from './rack/edits.ts';
import { readRack, type Signatures } from './rack/read.ts';

export function rackMapEdits(code: string, chain: number, cardId: string, name: string, cc: number, signatures: Signatures = []): Edits {
	const rack = readRack(code, chain, signatures);
	const param = rack?.cards.find((c) => c.id === cardId)?.params.find((p) => p.name === name);
	if (!rack || !param) return { refused: `No ${name} on ${cardId}` };
	if (param.kind === 'slider' && param.slider !== undefined) {
		const model = readChains(code);
		const from = 'error' in model ? undefined : model.sliders[param.slider]?.from;
		const edits = from === undefined ? undefined : knobEdits(code, from, cc);
		return edits ? { edits } : { refused: 'The slider was not found in the code' };
	}
	const pin = rackPinEdits(code, chain, cardId, name, signatures);
	if ('refused' in pin) return pin;
	const edits = pin.edits.map((edit) => ({ ...edit, insert: edit.insert.replace(/(slider\([^()]*\))(\)?)$/, `$1.knob(${cc})$2`) }));
	if (!hasKnobSnippet(code)) edits.push({ from: snippetPlace(code), to: snippetPlace(code), insert: KNOB_SNIPPET });
	const sorted = sortEdits(edits);
	return sorted ? { edits: sorted } : { refused: 'The edits of the map overlap' };
}
