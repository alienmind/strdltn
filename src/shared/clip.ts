// Which parts of a song the clip editors open, and where in the code they read and write. A part is a melody when it
// plays notes (`note(...)`, `n(...)` under `.scale(...)`, `chord(...)`), drums when it plays drum sounds (`s(...)` or
// `sound(...)` with names as `bd`, `sd`, `hh`, or with `.bank(...)`). Only a plain string as the argument is written
// back: notes built by code (`irand`, `.rib`, arrays, `part(...)`) open read-only with the reason. See "Clip editors"
// in doc/ARCHITECTURE.md.
//
// Parsed with acorn, with the options of upstream's transpiler, as src/shared/chains.ts does.
import { readChains, walk } from './chains.ts';
import { type AstNode as Node, parseSong } from './ast.ts';

export type ClipKind = 'melody' | 'drums';

/** A string literal in the code: where its text starts and ends (inside the quotes), and the text. */
export interface Literal {
	from: number;
	to: number;
	text: string;
}

export interface ClipSource {
	kind: ClipKind;
	/** Index into `readChains(code).chains`. */
	chain: number;
	label: string;
	name: string;
	color?: string;
	/** The call whose string is the clip: `note`, `n`, `s`, `sound`. Undefined when the part is built by code. */
	call?: 'note' | 'n' | 's' | 'sound';
	/** The string of that call. Undefined (read-only) when its argument is not a plain string. */
	literal?: Literal;
	/** Why the clip cannot be written, when it cannot. */
	reason?: string;
	/** Where `.velocity("...")` goes when it is new: after the clip's call. */
	callEnd?: number;
	/** `.velocity(...)` of the part: a string, a number, or something else (a slider, a signal) that is not written. */
	velocity?: { kind: 'string'; literal: Literal } | { kind: 'number'; value: number; from: number; to: number } | { kind: 'other' };
	/** `.scale("C:minor")`, when it is a plain name; `scalePattern` when it is a pattern. */
	scale?: string;
	scalePattern?: boolean;
	/** The `.scale(...)` call: its span from the dot to the closing parenthesis, and its argument as written (`SCALE`). */
	scaleCall?: { from: number; to: number; arg: string };
	/** `.bank("RolandTR909")`. */
	bank?: string;
	/** Calls after the string that move notes in time or pitch (`fast`, `mask`, `add`): the grid shows the string. */
	transforms: string[];
	/**
	 * The part's own notes are off: `note("~"/*off "c3 e3"*\/)`. `literal` is then the kept string inside the comment, so
	 * the editors show and write it; `from` and `to` span the rest and its comment, what turning them on replaces.
	 */
	off?: { from: number; to: number };
}

/** `"~"/*off "c3 e3"*\/` as the argument of a generator: the span of both and the kept string. */
function offGenerator(code: string, node: Node | undefined): { from: number; to: number; kept: Literal } | undefined {
	if (node?.type !== 'Literal' || node.value !== '~') return undefined;
	const match = /^\/\*off "([^"\\]*)"\*\//.exec(code.slice(node.end, node.end + 4000));
	if (!match) return undefined;
	const keptFrom = node.end + '/*off "'.length;
	return { from: node.start, to: node.end + match[0].length, kept: { from: keptFrom, to: keptFrom + match[1].length, text: match[1] } };
}

/** Calls that change when or what plays after the string, so the string alone is not what is heard. */
const TRANSFORMS = new Set(
	(
		'fast slow early late rev palindrome ply off jux juxBy superimpose layer struct mask euclid euclidRot euclidrot euclidLegato ' +
		'euclidLegatoRot segment seg chop striate slice splice every firstOf lastOf sometimes sometimesBy often rarely almostNever ' +
		'almostAlways degrade degradeBy undegradeBy iter iterBack chunk chunkBack linger swing swingBy nudge hurry inside outside echo ' +
		'stut add sub mul div transpose trans scaleTranspose scaleTrans strans arp arpWith voicing voicings ribbon rib zoom compress ' +
		'fastGap inv invert press pressBy brak shuffle scramble bite squeeze restart reset when whenmod someCyclesBy someCycles ' +
		'arrange pick inhabit squeeze stepJoin fit beat'
	).split(' '),
);

/** Sound names that make a part drums: the drum machine abbreviations of upstream's banks, and a few long names. */
const DRUM_WORDS = new Set(
	'bd sd hh oh ch cp rim rs lt mt ht cr rd cb perc tom kick snare hat hihat clap shaker sh tb tamb misc fx brk'.split(' '),
);

/** `bd`, `bd:3`, `tr909_bd`, `~` are drum words. */
export function isDrumWord(word: string): boolean {
	const base = word.split(':')[0].toLowerCase();
	if (base === '~' || base === '-') return true;
	if (DRUM_WORDS.has(base)) return true;
	const tail = base.split('_').pop() ?? '';
	return DRUM_WORDS.has(tail);
}

interface SpineCall {
	name: string;
	node: Node;
	args: Node[];
}

/** `note("c").s("saw").lpf(800)` as its calls from the first: note, s, lpf. Undefined when it does not start with a call. */
function spine(expression: Node): SpineCall[] | undefined {
	const calls: SpineCall[] = [];
	let node = expression;
	for (;;) {
		if (node?.type !== 'CallExpression') return undefined;
		const callee = node.callee;
		if (callee.type === 'Identifier') {
			calls.unshift({ name: callee.name, node, args: node.arguments });
			return calls;
		}
		if (callee.type !== 'MemberExpression' || callee.computed) return undefined;
		calls.unshift({ name: callee.property.name, node, args: node.arguments });
		node = callee.object;
	}
}

/** A plain string: "..." or '...', or a template without `${}`. Undefined for anything else. */
function literalOf(code: string, node: Node | undefined): Literal | undefined {
	if (!node) return undefined;
	if (node.type === 'Literal' && typeof node.value === 'string') {
		const text = code.slice(node.start + 1, node.end - 1);
		if (text.includes('\\')) return undefined;
		return { from: node.start + 1, to: node.end - 1, text };
	}
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
		const text = code.slice(node.start + 1, node.end - 1);
		if (text.includes('\\')) return undefined;
		return { from: node.start + 1, to: node.end - 1, text };
	}
	return undefined;
}

/** What a non-string argument is, for the reason: `irand`, `rib`, "an array", "a name". */
function whatIs(node: Node | undefined): string {
	if (!node) return 'nothing';
	if (node.type === 'CallExpression') {
		const s = spine(node);
		const names = s?.map((c) => c.name) ?? [];
		return names.length ? names.join('.') : 'code';
	}
	if (node.type === 'ArrayExpression') return 'an array';
	if (node.type === 'Identifier') return node.name;
	if (node.type === 'TemplateLiteral') return 'a template with ${}';
	if (node.type === 'Literal' && typeof node.value === 'number') return 'a number';
	return 'code';
}

function expressionOf(statement: Node): Node | undefined {
	if (statement.type === 'LabeledStatement') return statement.body?.type === 'ExpressionStatement' ? statement.body.expression : undefined;
	if (statement.type === 'ExpressionStatement') return statement.expression;
	return undefined;
}

/** The clip kind of every chain of `readChains(code)`, by index; undefined for a part that is neither. Pass the model when it is at hand. */
export function clipKinds(code: string, model: ReturnType<typeof readChains> = readChains(code)): (ClipKind | undefined)[] {
	if ('error' in model) return [];
	const program = parseCode(code);
	if (!program) return [];
	return model.chains.map((chain) => {
		const statement = (program.body as Node[]).find((s) => s.start === chain.from);
		const expression = statement && expressionOf(statement);
		return expression ? kindOf(code, expression) : undefined;
	});
}

function parseCode(code: string): Node | undefined {
	try {
		return parseSong(code);
	} catch {
		return undefined;
	}
}

function kindOf(code: string, expression: Node): ClipKind | undefined {
	const calls = spine(expression);
	if (calls) {
		const names = new Set(calls.map((c) => c.name));
		const sound = calls.find((c) => c.name === 's' || c.name === 'sound');
		const soundText = (offGenerator(code, sound?.args[0])?.kept ?? literalOf(code, sound?.args[0]))?.text;
		const drumSound = names.has('bank') || (soundText !== undefined && drumWords(soundText));
		const head = calls[0].name;
		if ((head === 's' || head === 'sound') && drumSound) return 'drums';
		if (names.has('note') || names.has('chord') || (names.has('n') && names.has('scale'))) return 'melody';
		if (names.has('n') && !drumSound && sound) return 'melody';
		if (drumSound && sound) return 'drums';
		if (!['stack', 'cat', 'seq', 'arrange', 'part', 'sequence', 'fastcat', 'slowcat', 'polymeter'].includes(head)) return undefined;
	}
	// Built by code: what does it play inside?
	let melody = false;
	let drums = false;
	walk(expression, [], (node) => {
		if (node.type !== 'CallExpression') return;
		const name = node.callee.type === 'Identifier' ? node.callee.name : node.callee.type === 'MemberExpression' ? node.callee.property?.name : undefined;
		if (name === 'note' || name === 'chord' || name === 'scale') melody = true;
		if (name === 'bank') drums = true;
		if (name === 's' || name === 'sound') {
			const text = literalOf(code, node.arguments[0])?.text;
			if (text && drumWords(text)) drums = true;
		}
	});
	return melody ? 'melody' : drums ? 'drums' : undefined;
}

/** Every word of the string is a drum sound (or a rest). */
function drumWords(text: string): boolean {
	const words = text.match(/[A-Za-z][A-Za-z0-9_#:]*/g) ?? [];
	return words.length > 0 && words.every(isDrumWord);
}

/** Where the clip of chain `chain` is in the code, and whether it can be written. Undefined for a part that is neither kind. */
export function readClipSource(code: string, chain: number): ClipSource | undefined {
	const model = readChains(code);
	if ('error' in model) return undefined;
	const info = model.chains[chain];
	const program = parseCode(code);
	if (!info || !program) return undefined;
	const statement = (program.body as Node[]).find((s) => s.start === info.from);
	const expression = statement && expressionOf(statement);
	if (!expression) return undefined;
	const kind = kindOf(code, expression);
	if (!kind) return undefined;
	const base: ClipSource = { kind, chain, label: info.label, name: info.name, color: info.color, transforms: [] };
	const calls = spine(expression);
	if (!calls || ['stack', 'cat', 'seq', 'arrange', 'part', 'sequence', 'fastcat', 'slowcat', 'polymeter'].includes(calls[0].name)) {
		return { ...base, reason: `the part is built by code (${calls?.[0].name ?? 'not a chain of calls'}), not from one string` };
	}
	const scale = calls.find((c) => c.name === 'scale');
	const scaleText = literalOf(code, scale?.args[0])?.text;
	const bank = calls.find((c) => c.name === 'bank');
	const velocity = calls.find((c) => c.name === 'velocity');
	const extra: Partial<ClipSource> = {
		...(scaleText && !/[\s<[{*]/.test(scaleText) ? { scale: scaleText } : scale ? { scalePattern: true } : {}),
		...(scale?.node.callee.type === 'MemberExpression' && scale.args.length === 1
			? { scaleCall: { from: scale.node.callee.object.end, to: scale.node.end, arg: code.slice(scale.args[0].start, scale.args[0].end) } }
			: {}),
		...(bank ? { bank: literalOf(code, bank.args[0])?.text ?? '?' } : {}),
		transforms: calls.filter((c) => TRANSFORMS.has(c.name)).map((c) => c.name),
	};
	if (velocity) {
		const literal = literalOf(code, velocity.args[0]);
		const arg = velocity.args[0];
		const number = arg?.type === 'Literal' && typeof arg.value === 'number' ? arg.value : undefined;
		extra.velocity = literal ? { kind: 'string', literal } : number !== undefined ? { kind: 'number', value: number, from: arg.start, to: arg.end } : { kind: 'other' };
	}
	const names = kind === 'melody' ? ['note', 'n'] : ['s', 'sound'];
	const target = calls.find((c) => names.includes(c.name));
	if (!target) {
		const chord = calls.find((c) => c.name === 'chord');
		return { ...base, ...extra, reason: chord ? 'chord symbols (chord(...)) are not written as notes' : 'no note or sound string to write' };
	}
	const call = target.name as ClipSource['call'];
	const off = offGenerator(code, target.args[0]);
	if (off) return { ...base, ...extra, call, literal: off.kept, off: { from: off.from, to: off.to }, callEnd: target.node.end };
	const literal = literalOf(code, target.args[0]);
	if (!literal) return { ...base, ...extra, call, callEnd: target.node.end, reason: `the ${call}s come from ${whatIs(target.args[0])}, not from a string` };
	return { ...base, ...extra, call, literal, callEnd: target.node.end };
}

/** One text edit, offsets into the code. */
export interface TextEdit {
	from: number;
	to: number;
	insert: string;
}
