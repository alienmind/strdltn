// What a Rack card does, from upstream's reference: the help that shows when the pointer rests on the card's title. A
// card of one call has that function's help; a card of several (a component, the Sequence, the Drum Rack) a line on
// the device and the help of each call it covers; a call the reference does not know says so and shows its arguments.
//
// To change the behavior, add a case to help.test.ts first.
import type { FunctionDoc } from '../catalog.ts';
import { findFunction } from '../functionHelp.ts';
import { resolvedCalls } from './calls.ts';
import { componentCard } from './components/index.ts';
import type { CardHelp, RackCard } from './types.ts';

/** The help of calls `names` (as written), each documented function once; `texts` gives an unknown call's code. */
export function callsHelp(names: readonly string[], docsOf: readonly FunctionDoc[], texts: (name: string) => string, summary?: string): CardHelp {
	const docs: CardHelp['docs'] = [];
	const unknown: string[] = [];
	for (const name of names) {
		const doc = findFunction(docsOf, name);
		if (!doc) unknown.push(texts(name));
		else if (!docs.some((d) => d.doc === doc)) docs.push({ doc, asked: name });
	}
	return { ...(summary ? { summary } : {}), docs, unknown };
}

/** The help of a card of the chain. `code` is the song, for the arguments of a call the reference does not know. */
export function cardHelp(code: string, card: RackCard, docsOf: readonly FunctionDoc[]): CardHelp | undefined {
	const texts = (name: string) => {
		const call = card.calls.find((c) => c.name === name);
		return call ? (call.followed?.text ?? code.slice(call.from, call.to)).replace(/^\s*\./, '') : name;
	};
	if (card.id === 'source') {
		const root = card.params[0];
		if (!root || root.name === 'pattern') return undefined;
		return callsHelp([root.name], docsOf, () => root.text ?? root.name);
	}
	const names = resolvedCalls(card.calls);
	if (!names.length) return undefined;
	return callsHelp(names, docsOf, texts, componentCard(card.kind)?.summary);
}
