// What a message of the Rack's page writes into the song: the edits of one gesture, for a part or for the body of a
// function (place.ts). A message that is not here writes nothing by itself: its host (src/extension/rack.ts) knows it.
import type { Edits } from '../chains.ts';
import type { FromDevices } from '../devices.ts';
import { distortTypeEdits } from './distortion.ts';
import { rackAddEdits, rackBypassEdits, rackCurveEdits, rackLfoEdits, rackMapEdits, rackOrderEdits, rackPinEdits, rackRemoveEdits, rackSlopeEdits, rackTextEdits } from './edits.ts';
import { shareEdits } from './extract.ts';
import { putBackEdits } from './putBack.ts';
import type { Signatures } from './read.ts';
import { rackSwapEdits } from './swapEdits.ts';

export interface MessagePlace {
	code: string;
	chain: number;
	signatures: Signatures;
	/** What the + writes for a function of the song or the library. Undefined: `kind` is none. */
	addFunction(code: string, chain: number, kind: string): Edits | undefined;
}

/** `action`: in a few words, for the log and the tests. */
export function messageEdits(message: FromDevices, { code, chain, signatures, addFunction }: MessagePlace): { action: string; edits: Edits } | undefined {
	switch (message.type) {
		case 'rackPin':
			return { action: `pin ${message.card}.${message.param}`, edits: rackPinEdits(code, chain, message.card, message.param, signatures) };
		case 'rackLfo':
			return { action: `lfo ${message.card}.${message.param}`, edits: rackLfoEdits(code, chain, message, signatures) };
		case 'rackBypass':
			return { action: `${message.remove ? 'remove' : 'bypass'} ${message.card}`, edits: (message.remove ? rackRemoveEdits : rackBypassEdits)(code, chain, message.card, signatures) };
		case 'rackOrder':
			return { action: `order ${message.order.join(',')}`, edits: rackOrderEdits(code, chain, message.order, signatures) };
		case 'rackAdd':
			return { action: `add ${message.kind}`, edits: rackSwapEdits(code, chain, message.replace, (text) => addFunction(text, chain, message.kind) ?? rackAddEdits(text, chain, message.kind, message.values, signatures), signatures) };
		case 'rackSlope':
			return { action: `slope ${message.slope}`, edits: rackSlopeEdits(code, chain, message.slope, signatures) };
		case 'rackText':
			return { action: `choose ${message.param} ${message.value}`, edits: rackTextEdits(code, chain, message, signatures) };
		case 'rackCurve':
			return { action: `curve ${message.card}.${message.param}`, edits: rackCurveEdits(code, chain, message, signatures) };
		case 'rackModMap':
			return { action: `map to ${message.control}`, edits: rackMapEdits(code, chain, message.card, message.control, signatures) };
		case 'rackDistType':
			return { action: `distort type ${message.distType}`, edits: distortTypeEdits(code, chain, message.card, message.distType, signatures) };
		case 'rackShare':
			return { action: `share ${message.request.name}`, edits: shareEdits(code, chain, message.request, signatures) };
		case 'rackPutBack':
			return { action: `put back ${message.card}`, edits: putBackEdits(code, chain, message.card, signatures) };
	}
	return undefined;
}
