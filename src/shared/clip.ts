// Which parts of a song the clip editors open, and where in the code they read and write. A part is a melody when it
// plays notes (`note(...)`, `n(...)` under `.scale(...)`, `chord(...)`), drums when it plays drum sounds (`s(...)` or
// `sound(...)` with names as `bd`, `sd`, `hh`, or with `.bank(...)`). Only a plain string as the argument is written
// back: notes built by code (`irand`, `.rib`, arrays, `part(...)`) open read-only with the reason. See "Clip editors"
// in doc/ARCHITECTURE.md.
//
// Parsed with acorn, with the options of upstream's transpiler, as src/shared/chains.ts does.
import { readChains, walk } from './chains.ts';
import { type AstNode as Node, parseSong } from './ast.ts';
import { type Literal, literalOf, miniOf, spine } from './callSpine.ts';
import { type Followed, follow, type SharedCode, sharedAt } from './follow.ts';
import { litCode, offSelectors, partForm, selectorClipTexts } from './partClips.ts';

export type { Literal } from './callSpine.ts';

export type ClipKind = 'melody' | 'drums';

/** One string of a drum part's sound and the calls written after it: `"hh*8".swingBy(0.2, 8)`. */
export interface DrumString {
	literal: Literal;
	/** Each call's name and its arguments as code. */
	calls: { name: string; args: string[] }[];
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
	/**
	 * Drums whose sound is `stack("bd*4", "hh*8".swingBy(0.2, 8))` or `"hh*8".palindrome()`: rows that play their own way
	 * (steps.ts). `from` and `to` span the whole argument, what a write replaces; `literal` is then undefined.
	 */
	drumStrings?: { from: number; to: number; strings: DrumString[] };
	/** A part in clip form (partClips.ts): the clip whose string `literal` is, and every clip of the part. */
	clip?: string;
	clips?: string[];
	/** A part in clip form: the span of its `"<...>".pickRestart(X)`, inside the off comment when its notes are off. */
	selectorCall?: { from: number; to: number };
	/** Why the clip cannot be written, when it cannot. */
	reason?: string;
	/** The string is in a const or a helper of the song: an edit changes every part that reads it. */
	shared?: SharedCode;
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
	 * the editors show and write it; `from` and `to` span the rest and its comment, what turning them on replaces. A part
	 * in clip form keeps its selector there instead (`offSelectors` of partClips.ts), and its clips read as when on.
	 */
	off?: { from: number; to: number };
}

/** `"~"/*off "c3 e3"*\/` as the argument of a generator: the span of both and the kept string. */
function offGenerator(code: string, node: Node | undefined): { from: number; to: number; kept: Literal } | undefined {
	if (node?.type !== 'Literal' || node.value !== '~') return undefined;
	const match = /^\/\*off "([^"\\]*)"\*\//.exec(code.slice(node.end, node.end + 4000));
	if (!match) return undefined;
	const [whole, text = ''] = match;
	const keptFrom = node.end + '/*off "'.length;
	return { from: node.start, to: node.end + whole.length, kept: { from: keptFrom, to: keptFrom + text.length, text } };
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
	const base = (word.split(':')[0] ?? '').toLowerCase();
	if (base === '~' || base === '-') return true;
	if (DRUM_WORDS.has(base)) return true;
	const tail = base.split('_').pop() ?? '';
	return DRUM_WORDS.has(tail);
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
export function clipKinds(song: string, model: ReturnType<typeof readChains> = readChains(song)): (ClipKind | undefined)[] {
	if ('error' in model) return [];
	const code = litCode(song);
	const program = parseCode(code);
	if (!program) return [];
	return model.chains.map((chain) => {
		const statement = (program.body as Node[]).find((s) => s.start === chain.from);
		const expression = statement && expressionOf(statement);
		return expression ? kindOf(code, follow(program, expression), program) : undefined;
	});
}

function parseCode(code: string): Node | undefined {
	try {
		return parseSong(code);
	} catch {
		return undefined;
	}
}

function kindOf(code: string, expression: Node, program: Node): ClipKind | undefined {
	const calls = spine(expression);
	if (calls) {
		const names = new Set(calls.map((c) => c.name));
		const sound = calls.find((c) => c.name === 's' || c.name === 'sound');
		const clipTexts = selectorClipTexts(code, program, sound?.args[0]);
		const soundText =
			(offGenerator(code, sound?.args[0])?.kept ?? literalOf(code, sound?.args[0]))?.text ??
			drumStringsOf(code, sound?.args[0])?.strings.map((d) => d.literal.text).join(' ');
		// A part of clips is a drum part when one clip is: a sample of the user in another clip does not change that.
		const drumSound = names.has('bank') || (clipTexts ? clipTexts.some(drumWords) : soundText !== undefined && drumWords(soundText));
		const head = calls[0]?.name ?? '';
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

/**
 * Where the clip of chain `chain` is in the code, and whether it can be written. Undefined for a part that is neither kind.
 * A part in clip form (partClips.ts) gives clip `clip`, or its first.
 */
export function readClipSource(song: string, chain: number, clip?: string): ClipSource | undefined {
	// An off selector read as on: the offsets are the song's own, so what is read here is written to the song.
	const code = litCode(song);
	const model = readChains(code);
	if ('error' in model) return undefined;
	const info = model.chains[chain];
	const program = parseCode(code);
	if (!info || !program) return undefined;
	const statement = (program.body as Node[]).find((s) => s.start === info.from);
	const written = statement && expressionOf(statement);
	if (!written) return undefined;
	const expression = follow(program, written);
	const kind = kindOf(code, expression, program);
	if (!kind) return undefined;
	const base: ClipSource = { kind, chain, label: info.label, name: info.name, color: info.color, transforms: [] };
	const calls = spine(expression);
	const head = calls?.[0];
	if (!calls || !head || ['stack', 'cat', 'seq', 'arrange', 'part', 'sequence', 'fastcat', 'slowcat', 'polymeter'].includes(head.name)) {
		return { ...base, reason: `the part is built by code (${head?.name ?? 'not a chain of calls'}), not from one string` };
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
	const callEnd = (target.node as Followed).after ?? target.node.end;
	const off = offGenerator(code, target.args[0]);
	if (off) return { ...base, ...extra, call, literal: off.kept, off: { from: off.from, to: off.to }, callEnd };
	if (selectorClipTexts(code, program, target.args[0])) {
		const selectorCall = { from: target.args[0].start, to: target.args[0].end };
		const offSelector = offSelectors(song).find((o) => o.selector.from === selectorCall.from);
		const offSpan = offSelector ? { off: { from: offSelector.from, to: offSelector.to } } : {};
		return clipOfPart(code, clip, { ...base, ...extra, call, callEnd, selectorCall, ...offSpan });
	}
	const strings = kind === 'drums' ? drumStringsOf(code, target.args[0]) : undefined;
	if (strings) return { ...base, ...extra, call, drumStrings: strings, callEnd, ...sharedIn(code, strings.from) };
	const literal = literalOf(code, target.args[0]);
	if (!literal) return { ...base, ...extra, call, callEnd, reason: `the ${call}s come from ${whatIs(target.args[0])}, not from a string` };
	return { ...base, ...extra, call, literal, callEnd, ...sharedIn(code, literal.from) };
}

function sharedIn(code: string, offset: number): Pick<ClipSource, 'shared'> {
	const shared = sharedAt(code, offset);
	return shared ? { shared } : {};
}

/** `stack("a", "b".rev())` or `"b".rev()`: every item a string, with or without calls after it. Undefined for anything else. */
function drumStringsOf(code: string, node: Node | undefined): ClipSource['drumStrings'] {
	if (!node || node.type !== 'CallExpression') return undefined;
	const items: (Node | undefined)[] = node.callee.type === 'Identifier' && node.callee.name === 'stack' ? node.arguments : [node];
	const strings = items.map((item) => stringWithCalls(code, item));
	if (!strings.length || strings.some((x) => !x)) return undefined;
	return { from: node.start, to: node.end, strings: strings as DrumString[] };
}

function stringWithCalls(code: string, node: Node | undefined): DrumString | undefined {
	const calls: DrumString['calls'] = [];
	while (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) {
		calls.unshift({ name: node.callee.property.name, args: (node.arguments as Node[]).map((a) => code.slice(a.start, a.end)) });
		node = node.callee.object;
	}
	const literal = miniOf(code, node);
	return literal ? { literal, calls } : undefined;
}

/** Clip `clip` (or the first) of a part in clip form: its string is what the editors show and write. */
function clipOfPart(code: string, clip: string | undefined, source: ClipSource): ClipSource {
	const form = partForm(code, source.chain);
	if (form.form !== 'clips') return { ...source, reason: form.form === 'other' ? form.reason : 'the part is not in clip form' };
	const entries = form.clips.clips;
	const entry = entries.find((e) => e.key === clip) ?? entries[0];
	if (!entry) return { ...source, reason: 'the part has no clips' };
	const named: ClipSource = { ...source, clip: entry.key, clips: entries.map((e) => e.key) };
	return entry.literal ? { ...named, literal: entry.literal } : { ...named, reason: `clip ${entry.key} is not a plain string` };
}

/** One text edit, offsets into the code. */
export interface TextEdit {
	from: number;
	to: number;
	insert: string;
}
