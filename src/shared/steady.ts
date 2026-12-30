// Whether a part plays the same in every bar. The Arrangement needs it when it cuts or moves a part that is written as
// one chain: `s("bd*4")` sounds the same from any bar, but `note("<c3 eb3>")` or a gain of `"<0@32 0.2@8>"` does not, so
// its piece has to say which of the part's bars it plays (arrangeCut.ts). When in doubt the answer is no: a piece that says
// its bars is right either way, only longer to read.
import type { AstNode as Node } from './ast.ts';
import { walk } from './chainWalk.ts';
import { parseMini, period } from './mini.ts';

/** Calls whose effect depends on the bar, whatever their arguments are. */
const BY_BAR = new Set([
	'slow', 'sparse', 'early', 'late', 'every', 'firstOf', 'lastOf', 'when', 'while', 'iter', 'iterBack', 'chunk', 'chunkBack', 'chunkInto', 'chunkBackInto',
	'palindrome', 'ribbon', 'rib', 'arrange', 'cat', 'slowcat', 'pick', 'inside', 'within', 'cpm', 'linger', 'swingBy', 'euclidLegato', 'shuffle', 'scramble',
	'degrade', 'degradeBy', 'undegradeBy', 'sometimes', 'sometimesBy', 'somecycles', 'somecyclesBy', 'often', 'rarely', 'almostNever', 'almostAlways', 'wchoose', 'choose', 'wchooseCycles', 'chooseCycles', 'randcat',
]);

/** Whether `expression` plays the same in every bar. A name it uses, a function or a signal counts as no. */
export function steady(expression: Node): boolean {
	let same = true;
	walk(expression, [], (node, parents) => {
		if (!same) return;
		const parent = parents.at(-1);
		if (node.type === 'Identifier') {
			const property = parent?.type === 'MemberExpression' && parent.property === node;
			const called = parent?.type === 'CallExpression' && parent.callee === node;
			if ((!property && !called) || BY_BAR.has(node.name)) same = false;
		} else if (/Function/.test(node.type)) same = false;
		else if (node.type === 'Literal' && typeof node.value === 'string') same = oneBar(node.value);
		else if (node.type === 'TemplateLiteral') same = node.expressions.length === 0 && oneBar(node.quasis[0]?.value?.cooked ?? '');
	});
	return same;
}

function oneBar(text: string): boolean {
	const mini = parseMini(text);
	// A sound or a file name with a sign in it is no mini-notation, and says nothing about bars.
	if ('error' in mini) return !/[<>/?{}|]/.test(text);
	return !text.includes('?') && period(mini) === 1;
}
