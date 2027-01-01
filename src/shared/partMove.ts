// A whole part of the song moved, taken out, copied and put in, for the headers of the Session's columns. A part is its
// labeled statement with the comment lines above it; a voice of a `stack(...)` is a column too: it moves inside its stack,
// and gets a part of its own when it leaves it. What a part reads (a `const`, a `register`) stays where it is, so a part
// never goes above it: the parts it passes go below it instead, and the columns come out in the same order.
import { type AstNode as Node, parseSong, parseSongWithComments } from './ast.ts';
import { constName } from './arrangeCut.ts';
import { chainStatements, expressionOf, readChains } from './chains.ts';
import { walk } from './chainWalk.ts';
import { spineRoot } from './chainRouting.ts';
import { buildColorEdit } from './colors.ts';
import { must } from './must.ts';
import { commentsAbove } from './partClips.ts';
import { songParts } from './songParts.ts';
import { splitStack } from './stackSplit.ts';

/** `order`: the column each column of the new song was before, undefined for a new one. */
export type PartEdit = { code: string; order: (number | undefined)[] } | { refused: string };

/** A copied part: its statement with its comments, and the declarations of its song that it reads. */
export interface CopiedPart {
	label: string;
	text: string;
	needs: Declared[];
}

interface Declared {
	names: string[];
	text: string;
}

interface Span {
	from: number;
	to: number;
}

const NO_PARSE = { refused: 'the code does not parse right now' };
/** Tags of the comments of a part. The others (`@title`, `@length`) are the song's and stay on top. */
const PART_TAG = /^\s*\/\/\s*@(color|colour|pads|drums)\b/;
const ANY_TAG = /^\s*\/\/\s*@\w/;

/** `edit` on the text with `\n` line endings, as the readers want it, and the line endings of the song back in what it gives. */
function onLines(code: string, edit: (code: string) => PartEdit): PartEdit {
	const result = edit(code.replaceAll('\r\n', '\n'));
	return 'refused' in result || !code.includes('\r\n') ? result : { ...result, code: result.code.replaceAll('\n', '\r\n') };
}

/** The lines of a part: its comments, its statement and what follows on its last line. Undefined when it shares a line. */
function blockOf(code: string, statement: Node): Span | undefined {
	const lineStart = code.lastIndexOf('\n', statement.start - 1) + 1;
	const lineEnd = code.indexOf('\n', statement.end);
	const to = lineEnd < 0 ? code.length : lineEnd;
	if (code.slice(lineStart, statement.start).trim() || !/^[ \t;]*(\/\/.*)?$/.test(code.slice(statement.end, to))) return undefined;
	let from = commentsAbove(code, statement.start);
	for (let at = from; at < lineStart; at = code.indexOf('\n', at) + 1) {
		const line = code.slice(at, code.indexOf('\n', at));
		if (ANY_TAG.test(line) && !PART_TAG.test(line)) from = code.indexOf('\n', at) + 1;
	}
	return { from, to };
}

/** The names a statement of the song gives to the ones below it: its variables, or the function it registers. */
function namesOf(statement: Node): string[] {
	const names: string[] = [];
	if (statement.type === 'VariableDeclaration') for (const { id } of statement.declarations) walk(id, [], (node) => void (node.type === 'Identifier' && names.push(node.name)));
	if ((statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') && statement.id) names.push(statement.id.name);
	walk(statement, [], (node) => {
		if (node.type === 'CallExpression' && node.callee.name === 'register') walk(node.arguments[0] ?? node, [], (arg) => void (arg.type === 'Literal' && names.push(String(arg.value))));
	});
	return names;
}

/** Every name in a piece of the song, methods too: `.wobble()` may be one the song registers. */
function namesIn(node: Node): Set<string> {
	const names = new Set<string>();
	walk(node, [], (one) => void (one.type === 'Identifier' && names.add(one.name)));
	return names;
}

/** The statements between `from` and `to` that part `statement` reads. */
function readsBetween(code: string, statement: Node, from: number, to: number): boolean {
	const names = namesIn(statement);
	return (parseSong(code).body as Node[]).some((other) => other.type !== 'LabeledStatement' && other.start >= from && other.end <= to && namesOf(other).some((name) => names.has(name)));
}

/** `list` with element `from` in front of the one that is at `before` now. */
function moved<T>(list: readonly T[], from: number, before: number): T[] {
	const rest = list.filter((_, i) => i !== from);
	rest.splice(before > from ? before - 1 : before, 0, must(list[from], 'the one that moves'));
	return rest;
}

/** Column `from` in front of column `before`; the number of columns puts it last. */
export function movePart(song: string, from: number, before: number): PartEdit {
	return onLines(song, (code) => {
		const parts = songParts(code);
		const part = parts[from];
		if (!part) return NO_PARSE;
		const order = moved(parts.map((_, i) => i), from, before);
		if (order.every((old, i) => old === i)) return { code, order };
		const [left, right] = [parts[before - 1], parts[before]];
		if (part.member !== undefined) {
			if (left?.chain === part.chain || right?.chain === part.chain) return moveVoice(code, part.chain, from, before, order);
			const split = splitStack(code, part.chain);
			return 'refused' in split ? split : movePart(split.code, from, before);
		}
		// Between two voices of a stack there is no place for a part: it goes past the stack.
		if (left && right && left.chain === right.chain) {
			const inside = parts.flatMap((p, i) => (p.chain === left.chain ? [i] : []));
			return movePart(code, from, before > from ? Math.max(...inside) + 1 : Math.min(...inside));
		}
		return moveStatement(code, part.chain, right?.chain ?? chainStatements(code).length, order);
	});
}

/**
 * Part `from` in front of part `before`, as the Faders count them: a strip per statement, where a stack has a column for
 * each of its voices. The number of parts puts it last. `label`: the one the strip has, so a song that changed is left alone.
 */
export function moveChain(song: string, label: string, from: number, before: number): PartEdit {
	return onLines(song, (code) => {
		const chains = chainStatements(code);
		const model = readChains(code);
		if ('error' in model) return NO_PARSE;
		if (model.chains[from]?.label !== label) return { refused: 'the song changed meanwhile' };
		const parts = songParts(code);
		const turned = moved(chains.map((_, i) => i), from, before);
		const order = turned.flatMap((chain) => parts.flatMap((part, column) => (part.chain === chain ? [column] : [])));
		return turned.every((old, i) => old === i) ? { code, order } : moveStatement(code, from, before, order);
	});
}

/** Part `from` of the song in front of part `before`, both by statement. */
function moveStatement(code: string, from: number, before: number, order: number[]): PartEdit {
	const statements = chainStatements(code);
	const blocks: Span[] = [];
	for (const statement of statements) {
		const block = blockOf(code, statement);
		if (!block) return { refused: 'a part shares its line with other code: move it in the code' };
		blocks.push(block);
	}
	const text = ({ from: start, to }: Span) => code.slice(start, to);
	const turned = moved(blocks.map((_, i) => i), from, before);
	const safe = turned.every((old, slot) => old <= slot || !readsBetween(code, statements[old], must(blocks[slot], 'a slot').from, must(blocks[old], 'a part').from));
	// Each part takes the place of another, so the empty lines and the code between them stay as they are.
	if (safe) {
		let out = code;
		for (let slot = blocks.length - 1; slot >= 0; slot--) {
			const place = must(blocks[slot], 'a slot');
			out = out.slice(0, place.from) + text(must(blocks[must(turned[slot], 'a part')], 'a part')) + out.slice(place.to);
		}
		return { code: withColors(code, out, order), order };
	}
	const first = Math.min(from, before);
	const last = Math.max(from, before - 1);
	// The parts from the first to the last of them, in their new order, after everything they read.
	const run = turned.slice(first, last + 1).map((old) => text(must(blocks[old], 'a part')));
	let out = code;
	for (let slot = last; slot >= first; slot--) {
		const place = must(blocks[slot], 'a slot');
		out = slot === last ? out.slice(0, place.from) + run.join('\n\n') + out.slice(place.to) : without(out, place);
	}
	return { code: withColors(code, out, order), order };
}

/** The code without some lines, and without the empty lines they would leave doubled. */
function without(code: string, { from, to }: Span): string {
	const before = code.slice(0, from);
	const after = code.slice(to).replace(/^\n/, '');
	return before === '' || /\n[ \t]*\n$/.test(before) ? before + after.replace(/^([ \t]*\n)+/, '') : before + after;
}

/** A voice in another place of its stack, with the comment that names it. */
function moveVoice(code: string, chain: number, from: number, before: number, order: number[]): PartEdit {
	const voices = voicesOf(code, chain);
	if ('refused' in voices) return voices;
	const first = songParts(code).findIndex((part) => part.chain === chain);
	const out = writeVoices(code, voices, moved(voices.voices, from - first, before - first));
	return { code: withColors(code, out, order), order };
}

interface Voice {
	above: string[];
	text: string;
	/** A comment at the end of its line. */
	after: string;
}

interface Voices extends Span {
	voices: Voice[];
	/** The indent of the voices when each has a line of its own. */
	indent?: string;
}

/** The voices of the stack part `chain` is, each with its comments. */
function voicesOf(code: string, chain: number): Voices | { refused: string } {
	const root = spineRoot(expressionOf(chainStatements(code)[chain]));
	const nodes = (root?.arguments ?? []) as Node[];
	const from = code.indexOf('(', root.callee.end) + 1;
	const to = root.end - 1;
	const inner = parseSongWithComments(code).comments.filter((c) => c.start >= from && c.end <= to && !nodes.some((n) => n.start <= c.start && c.end <= n.end));
	const own = nodes.map((node) => code.slice(code.lastIndexOf('\n', node.start - 1) + 1, node.start));
	const lines = own.every((lead) => !lead.trim());
	if (!lines) return inner.length ? { refused: 'its stack has comments between the voices: move it in the code' } : { from, to, voices: nodes.map((node) => ({ above: [], text: code.slice(node.start, node.end), after: '' })) };
	const voices = nodes.map((node, i): Voice => {
		const mine = inner.filter((c) => c.start >= (nodes[i - 1]?.end ?? from) && c.end <= (nodes[i + 1]?.start ?? to));
		const sameLine = (c: { start: number }, end: number) => !code.slice(end, c.start).includes('\n');
		const text = (c: Span | { start: number; end: number }) => ('start' in c ? code.slice(c.start, c.end) : '');
		const above = mine.filter((c) => c.end <= node.start && !(i > 0 && sameLine(c, nodes[i - 1].end)));
		const after = mine.filter((c) => c.start >= node.end && sameLine(c, node.end));
		return { above: above.map(text), text: code.slice(node.start, node.end), after: after.map(text).join(' ') };
	});
	const kept = voices.reduce((sum, voice) => sum + voice.above.length + (voice.after ? 1 : 0), 0);
	return kept < inner.length ? { refused: 'its stack has comments that belong to no voice: move it in the code' } : { from, to, voices, indent: own[0] ?? '' };
}

function writeVoices(code: string, { from, to, indent }: Voices, voices: readonly Voice[]): string {
	if (indent === undefined) return code.slice(0, from) + voices.map((voice) => voice.text).join(', ') + code.slice(to);
	const lines = voices.flatMap(({ above, text, after }) => [...above.map((line) => `${indent}${line}`), `${indent}${text},${after ? ` ${after}` : ''}`]);
	const close = /\n([ \t]*)$/.exec(code.slice(from, to))?.[1] ?? '';
	return `${code.slice(0, from)}\n${lines.join('\n')}\n${close}${code.slice(to)}`;
}

/** The song without column `column`. What only that part read stays. */
export function removePart(song: string, column: number): PartEdit {
	return onLines(song, (code) => {
		const parts = songParts(code);
		const part = parts[column];
		if (!part) return NO_PARSE;
		const order = parts.map((_, i) => i).filter((i) => i !== column);
		if (part.member !== undefined) {
			const voices = voicesOf(code, part.chain);
			if ('refused' in voices) return voices;
			const place = parts.slice(0, column).filter((p) => p.chain === part.chain).length;
			return { code: withColors(code, writeVoices(code, voices, voices.voices.filter((_, i) => i !== place)), order), order };
		}
		const block = blockOf(code, chainStatements(code)[part.chain]);
		if (!block) return { refused: 'the part shares its line with other code: take it out in the code' };
		return { code: withColors(code, without(code, block), order), order };
	});
}

/** Column `column` for a later paste, into this song or another. */
export function copyPart(song: string, column: number): CopiedPart | { refused: string } {
	const text = song.replaceAll('\r\n', '\n');
	const part = songParts(text)[column];
	if (!part) return NO_PARSE;
	const split = part.member === undefined ? { code: text } : splitStack(text, part.chain);
	if ('refused' in split) return split;
	const { code } = split;
	const model = readChains(code);
	const chain = songParts(code)[column]?.chain ?? -1;
	const statement = chainStatements(code)[chain];
	const block = statement && blockOf(code, statement);
	if (!block || 'error' in model) return { refused: 'the part shares its line with other code: copy it in the code' };
	const label = statement.label?.name ?? '$';
	const own = code.slice(block.from, block.to);
	const labeled = statement.label ? own : `${code.slice(block.from, statement.start)}$: ${code.slice(statement.start, block.to)}`;
	const { color, colorExplicit, colorName } = must(model.chains[chain], 'the copied part');
	// The part keeps the color it shows wherever it lands.
	return { label, text: colorExplicit || !color ? labeled : `// @color ${colorName ?? color}\n${labeled}`, needs: needsOf(code, statement) };
}

/** The declarations a statement reads, with those they read themselves, in the order of the song. */
function needsOf(code: string, statement: Node): Declared[] {
	const others = (parseSong(code).body as Node[]).filter((node) => node.type !== 'LabeledStatement' && node !== statement);
	const wanted = namesIn(statement);
	const found = new Set<Node>();
	for (let grown = true; grown; ) {
		grown = false;
		for (const node of others) {
			if (found.has(node) || !namesOf(node).some((name) => wanted.has(name))) continue;
			found.add(node);
			for (const name of namesIn(node)) wanted.add(name);
			grown = true;
		}
	}
	return others.filter((node) => found.has(node)).map((node) => ({ names: namesOf(node), text: code.slice(node.start, node.end) }));
}

/** The name in a label, without `$` and the signs of mute and solo. */
const bareLabel = (label: string) => label.replace(/^(_+|S(?=\$))/, '').replace(/_+$/, '').replace(/^\$/, '');

/** The label of a pasted part: its own when it is free, else the next number. Mute and solo stay. */
function freeLabel(label: string, used: readonly string[]): string {
	const name = bareLabel(label);
	const taken = new Set(used.map(bareLabel));
	if (!name || !taken.has(name)) return label;
	const base = name.replace(/\d+$/, '') || name;
	let n = 2;
	while (taken.has(`${base}${n}`)) n++;
	return label.replace(name, () => `${base}${n}`);
}

/** Column `column` called `typed`. Mute and solo, which are in the label too, stay as they are. */
export function renamePart(song: string, column: number, typed: string): PartEdit {
	const to = typed.trim().replace(/^\$/, '').replace(/[\s-]+/g, '_').replace(/_+$/, '');
	if (!/^[\p{L}][\p{L}\p{N}_]*$/u.test(to)) return { refused: 'a part has a name of letters and digits, a letter first' };
	return onLines(song, (code) => {
		const parts = songParts(code);
		const part = parts[column];
		if (!part) return NO_PARSE;
		if (part.member !== undefined) return { refused: 'a voice of a stack has no name of its own: move it out of the stack first' };
		const label = chainStatements(code)[part.chain]?.label;
		if (!label) return { refused: 'the song has one part without a name: put `$name:` in front of it first' };
		const names = labelsOf(code).filter((one) => one !== label.name).map(bareLabel);
		if (names.includes(to)) return { refused: `the song has a part ${to} already` };
		const name = bareLabel(label.name);
		const next = name ? label.name.replace(name, () => to) : label.name.replace('$', () => `$${to}`);
		return { code: code.slice(0, label.start) + next + code.slice(label.end), order: parts.map((_, i) => i) };
	});
}

function labelsOf(code: string): string[] {
	const model = readChains(code);
	return 'error' in model ? [] : model.chains.map((chain) => chain.label);
}

/** The clips objects (`"<...>".pickRestart(NAME)`) a part reads: a copy gets its own, so an edit of one leaves the other alone. */
function clipObjects(statement: Node): string[] {
	const names: string[] = [];
	walk(statement, [], (node) => {
		const [first] = node.type === 'CallExpression' && node.callee.property?.name === 'pickRestart' ? node.arguments : [];
		if (first?.type === 'Identifier' && !names.includes(first.name)) names.push(first.name);
	});
	return names;
}

/** `text` with the variable `name` called `to`. */
function renamed(text: string, name: string, to: string): string {
	const places: Span[] = [];
	walk(parseSong(text), [], (node, parents) => {
		const parent = parents.at(-1);
		const isKey = (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) || (parent?.type === 'Property' && parent.key === node && parent.value !== node);
		if (node.type === 'Identifier' && node.name === name && !isKey) places.push({ from: node.start, to: node.end });
	});
	return places.sort((a, b) => b.from - a.from).reduce((code, place) => code.slice(0, place.from) + to + code.slice(place.to), text);
}

/** The copied part in front of column `before`, with a free name and with what it reads and this song does not have. */
export function pastePart(song: string, copied: CopiedPart, before: number): PartEdit {
	return onLines(song, (code) => {
		const model = readChains(code);
		if ('error' in model) return NO_PARSE;
		if (model.chains.some((chain) => chain.bare)) return { refused: 'the song has one part without a name: put `$name:` in front of it first' };
		const columns = songParts(code).length;
		const label = freeLabel(copied.label, model.chains.map((chain) => chain.label));
		const body = parseSong(code).body as Node[];
		const known = new Set(body.filter((node) => node.type !== 'LabeledStatement').flatMap(namesOf));
		const added = copied.needs.filter((need) => !need.names.some((name) => known.has(name))).map((need) => need.text);
		let text = relabeled(copied, label);
		if (label !== copied.label) {
			for (const name of clipObjects(chainStatements(text)[0])) {
				const own = copied.needs.find((need) => need.names.length === 1 && need.names[0] === name);
				if (!own || !known.has(name)) continue;
				const free = constName([code, ...added].join('\n'), label);
				added.push(renamed(own.text, name, free));
				text = renamed(text, name, free);
			}
		}
		const end = code.trimEnd();
		const all = [...(end ? [end] : []), ...(added.length ? [added.join('\n')] : []), text].join('\n\n');
		const last = movePart(`${all}\n`, columns, Math.max(0, Math.min(before, columns)));
		if ('refused' in last) return last;
		const order = last.order.map((old) => (old === columns ? undefined : old));
		return { code: withColors(code, last.code, order), order };
	});
}

function relabeled({ text }: CopiedPart, label: string): string {
	const statement = chainStatements(text)[0];
	return text.slice(0, statement.label.start) + label + text.slice(statement.label.end);
}

/** `after` with the colors the parts had: a color that comes from the place in the song is written once the place is another. */
function withColors(before: string, after: string, order: readonly (number | undefined)[]): string {
	const [was, is] = [readChains(before), readChains(after)];
	if ('error' in was || 'error' in is) return after;
	const old = songParts(before);
	const wanted = new Map<number, string>();
	songParts(after).forEach((part, column) => {
		const from = old[order[column] ?? -1];
		const chain = from && was.chains[from.chain];
		if (chain?.color && is.chains[part.chain]?.color !== chain.color) wanted.set(part.chain, chain.colorName ?? chain.color);
	});
	return [...wanted].sort(([a], [b]) => b - a).reduce((code, [chain, color]) => {
		const edit = buildColorEdit(code, must(is.chains[chain], 'a part').from, color);
		return edit ? code.slice(0, edit.from) + edit.insert + code.slice(edit.to) : code;
	}, after);
}
