// A part placed in time by an `arrange` of its own, the form most corpus songs with a form use for sections
// (doc/CORPUS.md): the part's pattern in a `const`, and the part's line an `arrange` over it.
//
//     const bass = note("c2 eb2 g2 c3").s("sawtooth").lpf(600)
//     $bass: arrange([4, bass], [4, silence], [24, bass])
//
// The first cut or insert in the Arrangement on a part that says nowhere when it plays writes this, when the setting
// `strdltn.arrangementStyle` is "arrange" (the default; "mask" writes `.mask("<...>")` instead, runGestures.ts).
// Later gestures rewrite only the arrange's entries. Note that `arrange` starts its pattern again in each entry, as
// `pickRestart` does: a pattern that changes from cycle to cycle (`<a b c>`) starts over after a cut. See "Parts and
// clips in other authors' forms" in doc/ARCHITECTURE.md.
import { type AstNode as Node, parseSong } from './ast.ts';
import { walk } from './chainWalk.ts';
import type { SelectorRun } from './runSelector.ts';

/** How the first cut of a part with no form is written. */
export type ArrangementStyle = 'arrange' | 'mask';

/** An `arrange([n, NAME], [n, silence], ...)` whose entries are bar counts and names: a part's form in time. */
export interface ArrangeForm {
	/** Each entry's bars and its name; none for `silence`. */
	runs: SelectorRun[];
	/** Where the entries are, from the first `[` to the last `]`, and what is written between two entries. */
	from: number;
	to: number;
	gap: string;
	/** The names the entries play, in order of first use. */
	keys: string[];
}

/** Names the transpiler or the song itself calls: a `const` of that name would hide them. */
const RESERVED = new Set([
	'arrange', 'silence', 'stack', 'mini', 'm', 'note', 'n', 's', 'sound', 'pure', 'seq', 'cat', 'register', 'samples',
	'setcps', 'setcpm', 'all', 'hush', 'sliderWithID', 'slider', 'sine', 'saw', 'square', 'tri', 'rand', 'perlin', 'chord',
	'scale', 'mask', 'p', 'h', 'H', 'x', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
	'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import',
	'in', 'instanceof', 'let', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var',
	'void', 'while', 'with', 'yield', 'undefined', 'NaN', 'Infinity',
]);

/**
 * A `const` name for part `name` that the song does not use yet: `bass` for "bass", `lead_synth` for "lead synth",
 * `part` when nothing is left of the name; then `bassPart`, `bassPart2`... when the name is taken or reserved.
 */
export function constName(code: string, name: string): string {
	const words = name.replace(/^[_S]*\$/, '').replace(/[^A-Za-z0-9_]+/g, ' ').trim().split(/\s+/).filter(Boolean);
	let base = words.slice(0, 3).join('_').slice(0, 24);
	if (!base) base = 'part';
	if (/^[0-9]/.test(base)) base = `part_${base}`;
	const names = identifiers(code);
	const used = (candidate: string) => RESERVED.has(candidate) || names.has(candidate);
	if (!used(base)) return base;
	for (let i = 1; ; i++) {
		const candidate = `${base}Part${i > 1 ? i : ''}`;
		if (!used(candidate)) return candidate;
	}
}

/** The names the code uses as variables (not as a method or a property name): words in comments and strings do not count. */
function identifiers(code: string): Set<string> {
	const out = new Set<string>();
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		// Half-typed code: every word counts, so a clash is avoided at the cost of a longer name.
		for (const word of code.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) ?? []) out.add(word);
		return out;
	}
	walk(program, [], (node: Node, parents: Node[]) => {
		const parent = parents.at(-1);
		const property = parent?.type === 'MemberExpression' && parent.property === node && !parent.computed;
		if (node.type === 'Identifier' && !property) out.add(node.name);
	});
	return out;
}

/** The arrange form of a part's expression, or undefined when it is no `arrange` of bar counts and names. */
export function arrangeForm(code: string, expression: Node): ArrangeForm | undefined {
	if (expression?.type !== 'CallExpression' || expression.callee?.type !== 'Identifier' || expression.callee.name !== 'arrange') return undefined;
	const args: Node[] = expression.arguments ?? [];
	if (!args.length) return undefined;
	const runs: SelectorRun[] = [];
	for (const arg of args) {
		const [bars, part] = arg?.type === 'ArrayExpression' && arg.elements?.length === 2 ? arg.elements : [];
		if (bars?.type !== 'Literal' || typeof bars.value !== 'number' || !(bars.value > 0) || part?.type !== 'Identifier') return undefined;
		runs.push({ ...(part.name === 'silence' ? {} : { key: part.name }), bars: bars.value, style: '@' });
	}
	const gap = args.length > 1 ? code.slice(args[0].end, args[1].start) : ', ';
	const keys = [...new Set(runs.flatMap((r) => (r.key ? [r.key] : [])))];
	return { runs, from: args[0].start, to: args.at(-1).end, gap, keys };
}

/** Whether an `arrange` places one part in time (its entries play one name, or silence), not the song's sections. */
export function isPartArrange(code: string, node: Node): boolean {
	const form = arrangeForm(code, node);
	return !!form && form.keys.length === 1;
}

/** The entries for `runs`, written with the author's gap between them. */
export function writeArrange(form: Pick<ArrangeForm, 'gap'>, runs: readonly SelectorRun[]): string {
	return runs.map((run) => `[${Number.isInteger(run.bars) ? run.bars : Math.round(run.bars * 1000) / 1000}, ${run.key ?? 'silence'}]`).join(form.gap);
}

/** The spaces and tabs before `offset` on its line, when only those are there: the indent of a statement. */
function indentAt(code: string, offset: number): string {
	const lineStart = code.lastIndexOf('\n', offset - 1) + 1;
	const before = code.slice(lineStart, offset);
	return /^[ \t]*$/.test(before) ? before : '';
}

/**
 * The code with part `expression` moved into `const NAME = ...` on a line of its own at `at` (the start of the
 * comment lines above the part's statement, which starts at `statement`, so they stay with the part), with the
 * statement's indent, and the part replaced by `arrange(entries)`. The new line ends as the file's lines do.
 */
export function moveIntoArrange(code: string, expression: Node, statement: number, at: number, name: string, runs: readonly SelectorRun[]): string {
	const eol = code.includes('\r\n') ? '\r\n' : '\n';
	const declaration = `${indentAt(code, statement)}const ${name} = ${code.slice(expression.start, expression.end)}${eol}`;
	const arrange = `arrange(${writeArrange({ gap: ', ' }, runs.map((r) => (r.key ? { ...r, key: name } : r)))})`;
	return code.slice(0, at) + declaration + code.slice(at, expression.start) + arrange + code.slice(expression.end);
}
