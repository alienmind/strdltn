// The parts of a song as every view shows them: a labeled line is a part, and so is each member of a part's top-level
// `stack(...)`, since that is how most songs without labels hold their instruments:
//
//     stack(
//       // kick
//       s("bd*4"),
//       // bass
//       note("c2 eb2").s("sawtooth"),
//     ).room(.3)
//
// gives the parts "kick" and "bass" of chain 0. A member is named by the comment on the line above it or at the end of
// its line, else as the Faders view names it (`chains.ts`). Its key is its chain's engine key and its place:
// `$#0/1`, `/0` for a song without labels. See "Stack members as parts" in doc/ARCHITECTURE.md.
import { chainStatements, expressionOf, readChains, spineGain } from './chains.ts';

export interface SongPart {
	/** The key of its lane: the chain's engine key (`$kick`, `$#1`, empty for a bare song), and `/<n>` for member n. */
	key: string;
	chain: number;
	/** `StackMember.index` of the member, for a part that is one. */
	member?: number;
	/** Its place in the stack, for a member. */
	place?: number;
	name: string;
	/** The part's expression: the chain's statement, or the member. */
	from: number;
	to: number;
}

/** The engine's key of each chain: as labeled, `$#n` for the n-th `$:`, empty for a bare song. */
export function chainKeys(model: { chains: readonly { label: string }[] }): string[] {
	let anonymous = 0;
	return model.chains.map((chain) => (chain.label === '$' ? `$#${anonymous++}` : chain.label));
}

/** The engine keys of the chains in `sight`, the strips the Faders view shows: the engine meters these parts only. */
export function sightLabels(model: { chains: readonly { label: string }[] }, sight: readonly number[]): string[] {
	const keys = chainKeys(model);
	return sight.flatMap((chain) => (keys[chain] === undefined ? [] : [keys[chain]]));
}

/** The comment that names a member: on its own line right above it, or at the end of its line. */
export function memberComment(code: string, from: number): string | undefined {
	const lineStart = code.lastIndexOf('\n', from - 1) + 1;
	const lineEnd = code.indexOf('\n', from);
	const line = code.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
	const trailing = /\/\/\s*(.+?)\s*$/.exec(line.slice(from - lineStart));
	const alone = /^\s*$/.test(code.slice(lineStart, from));
	if (alone && lineStart > 0) {
		const above = code.slice(code.lastIndexOf('\n', lineStart - 2) + 1, lineStart - 1);
		const comment = /^\s*\/\/\s*(.+?)\s*$/.exec(above);
		if (comment?.[1] && !comment[1].startsWith('@')) return comment[1].slice(0, 40);
	}
	// A trailing comment names the member only when the member starts its line: on `stack(a, b) // drums` it names both.
	return alone ? trailing?.[1]?.slice(0, 40) : undefined;
}

/** The parts of the song, in the order of the code; empty when it does not parse. */
export function songParts(code: string): SongPart[] {
	const model = readChains(code);
	if ('error' in model) return [];
	const keys = chainKeys(model);
	return model.chains.flatMap((chain, index): SongPart[] => {
		const key = keys[index] ?? '';
		const group = model.stacks.find((g) => g.chain === index && g.member === undefined);
		if (!group || group.members.length < 2) return [{ key, chain: index, name: chain.name, from: chain.from, to: chain.to }];
		return group.members.map((m, place) => {
			const member = model.members[m]!;
			return { key: `${key}/${place}`, chain: index, member: m, place, name: memberComment(code, member.from) ?? member.name, from: member.from, to: member.to };
		});
	});
}

/** One call after a stack's closing `)`: `room` of `stack(...).room(.3)`, with its arguments as written. */
export interface BusCall {
	name: string;
	args: string;
}

/**
 * The bus effects of each chain whose expression is a `stack(...)` followed by calls: what the stack's members go
 * through together (`stack(...).room(.3).cpm(124/4)`). By chain index; chains that are no such stack are left out.
 */
export function stackBuses(code: string): Record<number, BusCall[]> {
	const out: Record<number, BusCall[]> = {};
	let statements;
	try {
		statements = chainStatements(code);
	} catch {
		return out;
	}
	statements.forEach((statement, chain) => {
		const calls: BusCall[] = [];
		let node = expressionOf(statement);
		while (node?.type === 'CallExpression' && node.callee?.type === 'MemberExpression') {
			const args = node.arguments.length ? code.slice(node.arguments[0].start, node.arguments.at(-1).end) : '';
			calls.unshift({ name: String(node.callee.property?.name ?? '?'), args: args.length > 24 ? `${args.slice(0, 23)}...` : args });
			node = node.callee.object;
		}
		if (node?.type === 'CallExpression' && node.callee?.type === 'Identifier' && node.callee.name === 'stack' && calls.length) out[chain] = calls;
	});
	return out;
}

/**
 * The gain each chain writes in its code, by chain index: a number as it is written, `in code` for a pattern, a name or
 * a signal. A chain without a `.gain(...)` of its own is left out.
 */
export function gainTexts(code: string): Record<number, string> {
	const out: Record<number, string> = {};
	let statements;
	try {
		statements = chainStatements(code);
	} catch {
		// The code does not parse: the page shows the last good model and says so.
		return out;
	}
	statements.forEach((statement, chain) => {
		const argument = spineGain(expressionOf(statement))?.arguments?.[0];
		if (argument) out[chain] = argument.type === 'Literal' && typeof argument.value === 'number' ? code.slice(argument.start, argument.end) : 'in code';
	});
	return out;
}
