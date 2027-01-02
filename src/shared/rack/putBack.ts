// "Put it into the part again": the call of a shared device becomes the calls of its function, with the part's numbers in
// place of the arguments. The function stays in the song, for the parts that still call it.
//
// To change the behavior, add a case to putBack.test.ts first.
import type { AstNode as Node } from '../ast.ts';
import { type Edits, readChains } from '../chains.ts';
import { isSliderCall, walk } from '../chainWalk.ts';
import { followedText, withArguments } from '../follow.ts';
import { isFunction, readsOf } from '../functionBody.ts';
import { declaredFunctions, functionKind } from '../songFunctions.ts';
import { literalNumber } from './params.ts';
import { chainPlace } from './place.ts';
import { readRack, type Signatures } from './read.ts';
import { spineOf } from './spine.ts';

export function putBackEdits(code: string, chain: number, cardId: string, signatures: Signatures = []): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const place = chainPlace(code, model, chain);
	const call = readRack(code, chain, signatures)?.cards.find((card) => card.id === cardId && !card.bypassed)?.calls[0];
	const item = place && spineOf(code, place.expression).items.find((one) => one.dot === call?.from);
	if (!item) return { refused: `No card ${cardId}` };
	const title = functionKind(item.name);
	const body = declaredFunctions(code).find((one) => one.name === item.name)?.body;
	if (!body) return { refused: `${title} is more than one chain: its code cannot stand in a part` };
	const pattern = body.names.at(-1) ?? '';
	const { root } = spineOf(code, body.expression);
	if (root.type !== 'Identifier' || root.name !== pattern || readsOf(body.expression, new Set([pattern])).length !== 1) return { refused: `${title} uses the pattern more than once: its code cannot stand in a part` };
	if (item.args.length !== body.names.length - 1) return { refused: `The call of ${title} does not have an argument for each of its numbers` };
	const wrong = item.args.map((arg, i) => argumentRefusal(body.expression, body.names[i] ?? '', arg)).find((one) => one);
	if (wrong) return { refused: `${title}: ${wrong}` };
	const given = withArguments(body.names.slice(0, -1).map((name) => ({ type: 'Identifier', name })), body.expression, item.args);
	if (!given) return { refused: `${title} is called in a way that cannot be read` };
	const text = followedText(code, given);
	// Comments and line breaks between the pattern and its first call come along.
	return { edits: [{ from: item.dot, to: item.end, insert: text.slice(root.end - body.expression.start) }] };
}

/** Why `arg` cannot be written at every place of `name`. A plain number can; a slider only where it is the whole value, and once, or there would be two. */
function argumentRefusal(expression: Node, name: string, arg: Node): string | undefined {
	const number = literalNumber(arg) !== undefined;
	// `"2"` is a pattern in Strudel: it can be given to a call, and not calculated with.
	if (number && typeof arg.value !== 'string') return undefined;
	const slider = isSliderCall(arg) || (arg.type === 'CallExpression' && arg.callee.type === 'MemberExpression' && isSliderCall(arg.callee.object));
	if (!slider && !number && arg.type !== 'Identifier') return `${name} is a pattern, which a function reads before its calls do`;
	const places = readsOf(expression, new Set([name]));
	if (slider && places.length > 1) return `${name} is a slider and is used ${places.length} times`;
	let whole = 0;
	walk(expression, [], (node, parents) => {
		if (node.type !== 'CallExpression' || parents.some(isFunction)) return;
		whole += (node.arguments as Node[]).filter((one) => places.some((use) => use.from === one.start && use.to === one.end)).length;
	});
	return whole === places.length ? undefined : `${name} is a slider, a name or a text inside a longer expression`;
}
