// The clips of a part, as a column of Live's Session view holds them: an object of named strings, and one selector
// string that says which clip plays for how many bars:
//
//     const BASS = { A: "c2 ~ c2 eb2", B: "<f2 ab2> ~ c3 g2" }
//     $bass: note("<A@4 A@8 B@8>".pickRestart(BASS)).s("sawtooth")
//
// A key of the object is a clip (a cell of the Session grid). A run `X@n` of the selector is a clip of n bars in the
// Arrangement, `~@n` an empty run. `pickRestart` starts the clip from its own beginning at every run and loops it while
// the run lasts (measured with @strudel/core 1.2.6). The selector must be one `<...>` alternation: a bare `"A"` restarts
// every bar, so only the first bar of a longer clip would play. This file reads that form; clipEdit.ts writes it. See
// "Clips of a part" in doc/ARCHITECTURE.md.
import { type AstNode as Node, parseExpression, parseSong } from './ast.ts';
import { type Literal, miniOf, spine, type SpineCall } from './callSpine.ts';
import { chainStatements, expressionOf, readChains, walk } from './chains.ts';
import { type DrumStrings, drumStringsOf } from './drumStrings.ts';
import { follow } from './follow.ts';
import { arrangeForm, isPartArrange } from './arrangeCut.ts';
import { songSelectors } from './partRuns.ts';
import { mod } from './mini.ts';
import { placeSelector } from './runSelector.ts';
import { textMemo } from './textMemo.ts';

/** A run of the selector: `key` for `X@n`, none for `~@n`. */
export interface Run {
	key?: string;
	bars: number;
}

/** A run with the bar it starts on (0 is the song's first bar). */
export interface PlacedRun extends Run {
	start: number;
}

export interface ClipEntry {
	key: string;
	/** The key as written, quotes included when it is quoted. */
	keyFrom: number;
	keyTo: number;
	/** The clip's string. Undefined when the value is not a plain string in double quotes or backticks. */
	literal?: Literal;
	/** The value is strings with calls after them, `stack("bd*4", "hh*8".rev())`: drums whose rows play their own way. */
	strings?: DrumStrings;
}

/** Where a new entry of the object goes: `before + 'KEY: "..."' + after` inserted at `at`. */
export interface EntrySpot {
	at: number;
	before: string;
	after: string;
}

export type GeneratorCall = 'note' | 'n' | 's' | 'sound';

export interface PartClips {
	chain: number;
	call: GeneratorCall;
	/** The selector's text, inside its quotes. */
	selector: Literal;
	runs: PlacedRun[];
	/** The bars of all runs together: one pass of the selector. */
	total: number;
	clips: ClipEntry[];
	add: EntrySpot;
	/** The name of the object, when it is a `const` of the song. */
	name?: string;
}

export type PartForm =
	/** In clip form: the runs and the clips can be edited. */
	| { form: 'clips'; clips: PartClips }
	/** One plain string, `note("c2 eb2")`: its first edit turns it into clip form. */
	| { form: 'plain'; call: GeneratorCall; literal: Literal; arg: { from: number; to: number }; insertAt: number; name: string }
	| { form: 'other'; reason: string };

const GENERATORS: readonly string[] = ['note', 'n', 's', 'sound'];
/** A key Strudel's mini-notation reads as one word: a letter, then letters and digits. A digit first would be an index. */
export const CLIP_KEY = /^[A-Za-z][A-Za-z0-9]*$/;
const TOKEN = /^(~|[A-Za-z][A-Za-z0-9]*)(?:@(\d+))?$/;

/** `<A@4 ~@2 B>` as its runs, or undefined when it is not one alternation of keys with whole bar counts. */
export function parseRuns(text: string): Run[] | undefined {
	const inner = /^\s*<([^<>[\]{}]*)>\s*$/.exec(text)?.[1];
	if (inner === undefined) return undefined;
	const runs: Run[] = [];
	for (const token of inner.trim().split(/\s+/).filter(Boolean)) {
		const match = TOKEN.exec(token);
		const bars = match ? Number(match[2] ?? 1) : 0;
		if (!match || bars < 1) return undefined;
		runs.push(match[1] === '~' ? { bars } : { key: match[1], bars });
	}
	return runs.length ? runs : undefined;
}

/** The runs with the bar each starts on. */
export function placeRuns(runs: readonly Run[]): PlacedRun[] {
	let start = 0;
	return runs.map((run) => {
		const placed = { ...run, start };
		start += run.bars;
		return placed;
	});
}

/** The selector for `runs`: neighbouring empty runs merge, a run of one bar has no `@1`. */
export function writeRuns(runs: readonly Run[]): string {
	const merged: Run[] = [];
	for (const run of runs) {
		if (run.bars <= 0) continue;
		const last = merged.at(-1);
		if (last && !last.key && !run.key) last.bars += run.bars;
		else merged.push({ ...run });
	}
	if (!merged.length) merged.push({ bars: 1 });
	return `<${merged.map((run) => `${run.key ?? '~'}${run.bars === 1 ? '' : `@${run.bars}`}`).join(' ')}>`;
}

/** The runs cut or padded with an empty run to `total` bars, so every part's selector has the song's length. */
export function fitRuns(runs: readonly Run[], total: number): Run[] {
	const out: Run[] = [];
	let at = 0;
	for (const run of runs) {
		if (at >= total) break;
		const bars = Math.min(run.bars, total - at);
		out.push({ ...run, bars });
		at += bars;
	}
	if (at < total) out.push({ bars: total - at });
	return out;
}

/**
 * The runs repeated until they fill `total` bars: a selector shorter than the song loops, so written out this way it plays
 * the same. Runs already that long stay as they are.
 */
export function loopRuns(runs: readonly Run[], total: number): Run[] {
	const once = runs.reduce((sum, run) => sum + run.bars, 0);
	if (once <= 0 || once >= total) return runs.map((run) => ({ ...run }));
	return fitRuns(Array.from({ length: Math.ceil(total / once) }, () => runs).flat(), total);
}

/**
 * Bars `start` to `start + bars` set to `key` (empty when none), over whatever was there, as a clip dropped in Live's
 * Arrangement replaces what it covers. A run cut in two keeps its key on both sides; the right side then starts its clip
 * from the beginning, as `pickRestart` restarts at every run.
 */
export function overwrite(runs: readonly Run[], start: number, bars: number, key: string | undefined, total: number): Run[] {
	const from = Math.max(0, Math.min(total, start));
	const to = Math.max(from, Math.min(total, start + bars));
	const out: Run[] = [];
	let placed = false;
	const place = () => {
		if (!placed && to > from) out.push(key ? { key, bars: to - from } : { bars: to - from });
		placed = true;
	};
	for (const run of placeRuns(fitRuns(runs, total))) {
		const end = run.start + run.bars;
		if (end <= from) out.push(strip(run));
		else if (run.start >= to) {
			place();
			out.push(strip(run));
		} else {
			if (run.start < from) out.push({ ...strip(run), bars: from - run.start });
			place();
			if (end > to) out.push({ ...strip(run), bars: end - to });
		}
	}
	place();
	return fitRuns(out, total);
}

function strip(run: PlacedRun): Run {
	return run.key ? { key: run.key, bars: run.bars } : { bars: run.bars };
}

/** The run that holds bar `bar`. */
export function runAt(runs: readonly PlacedRun[], bar: number): PlacedRun | undefined {
	return runs.find((run) => bar >= run.start && bar < run.start + run.bars);
}

/**
 * The cycle of clip `key`'s own string that plays at song bar `bar`: `pickRestart` starts the string again at every run, so
 * it counts from the run's first bar. 0, the string's start, when the clip does not play at that bar.
 */
export function clipCycle(clips: Pick<PartClips, 'runs' | 'total'>, key: string | undefined, bar: number): number {
	if (clips.total <= 0) return 0;
	const at = mod(bar, clips.total);
	const run = runAt(clips.runs, at);
	return run?.key !== undefined && run.key === key ? at - run.start : 0;
}

/** The name of the first clip of part `part`, `kick` as `Kick`. The views show it before the part has clips, so a first cut renames nothing. */
export function firstClip(part: string): string {
	const words = part.split(/[^A-Za-z0-9]+/).map((word) => word.charAt(0).toUpperCase() + word.slice(1));
	const key = words.join('').replace(/^\d+/, '');
	return CLIP_KEY.test(key) ? key : 'A';
}

/** The first key of the form `A`, `B`... `Z`, `A2`... that `taken` does not have. The second clip of a part is `B`, whatever the first is called. */
export function nextKey(taken: readonly string[]): string {
	for (let round = 1; ; round++) {
		for (let c = round === 1 && taken.length ? 1 : 0; c < 26; c++) {
			const key = String.fromCharCode(65 + c) + (round > 1 ? round : '');
			if (!taken.includes(key)) return key;
		}
	}
}

/** What part `chain` is: in clip form, one plain string that can become one, or something the editing leaves alone. */
export function partForm(code: string, chain: number): PartForm {
	return partForms(code)[chain] ?? { form: 'other', reason: 'no such part, or the code does not parse right now' };
}

/**
 * `partForm` of every part, reading the code once: empty when it does not parse. A part whose notes are off
 * (`offSelectors`) is read as it plays when on: its clips are still the Arrangement's and the Session's to show and edit.
 */
export function partForms(song: string): PartForm[] {
	const code = litCode(song);
	let program: Node;
	let statements: Node[];
	try {
		program = parseSong(code);
		statements = chainStatements(code);
	} catch {
		return [];
	}
	const model = readChains(code);
	return statements.map((statement, chain) => formOf(code, program, statement, chain, 'error' in model ? 'part' : (model.chains[chain]?.name ?? 'part')));
}

function formOf(code: string, program: Node, statement: Node, chain: number, name: string): PartForm {
	const expression = expressionOf(statement);
	if (arrangedByLists(expression)) return { form: 'other', reason: 'the part is arranged with part(...) lists: edit them in the code' };
	const calls = spine(follow(program, expression));
	const head = calls?.[0];
	if (!head || !GENERATORS.includes(head.name)) return { form: 'other', reason: `the part is built by code (${head?.name ?? 'not a chain of calls'}), not from one string` };
	const order = sliceOrder(code, calls);
	const call = order ? 'n' : (head.name as GeneratorCall);
	const arg = order ?? head.args[0];
	// A string in a const or a helper is not this part's alone: a clip form written there would move other parts.
	if (arg && !(statement.start <= arg.start && arg.end <= statement.end)) return { form: 'other', reason: `its ${call}(...) is in a const or a helper of the song, not in the part` };
	if (isSelectorCall(arg)) return clipsForm(code, program, chain, call, arg);
	const literal = miniOf(code, arg);
	if (!literal) return { form: 'other', reason: `its ${call}(...) is made by code, not written as one string` };
	if (/^\s*~\s*$/.test(literal.text)) return { form: 'other', reason: `the ${call}s are not one plain string` };
	return { form: 'plain', call, literal, arg: { from: arg.start, to: arg.end }, insertAt: commentsAbove(code, statement.start), name };
}

/**
 * The order of the slices of a cut sample, `s("breaks165").slice(16, "0 3 [2 2]")`: that is what one clip of a break has
 * and another has not, the sample is the same in all. Undefined when the sound itself is a pattern or picks clips.
 */
function sliceOrder(code: string, calls: SpineCall[]): Node | undefined {
	const [head] = calls;
	if (!head || !['s', 'sound'].includes(head.name) || !/^\s*\w+(:\d+)?\s*$/.test(miniOf(code, head.args[0])?.text ?? '')) return undefined;
	return calls.find(({ name, args }) => (name === 'slice' || name === 'splice') && args.length === 2)?.args[1];
}

/** The strings of the clips a `"<...>".pickRestart(X)` argument chooses from, or undefined for any other argument. */
export function selectorClipTexts(code: string, program: Node, node: Node | undefined): string[] | undefined {
	if (!isSelectorCall(node)) return undefined;
	const lookup = node.arguments[0];
	const object = lookup?.type === 'Identifier' ? constObject(program, lookup.name)?.node : lookup?.type === 'ObjectExpression' ? lookup : undefined;
	const entries = object && entriesOf(code, object);
	return entries?.flatMap((entry: ClipEntry) => (entry.literal ? [entry.literal.text] : (entry.strings?.strings ?? []).map((s) => s.literal.text)));
}

/** `"<...>".pickRestart(X)`. */
function isSelectorCall(node: Node | undefined): boolean {
	return node?.type === 'CallExpression' && node.callee?.type === 'MemberExpression' && !node.callee.computed && node.callee.property?.name === 'pickRestart';
}

const OFF_OPEN = '"~"/*off ';
const OFF_CLOSE = '*/';

/**
 * A part in clip form with its own notes off, as MIDI in and the generator's LED write it:
 * `n("~"/*off "<A@4 B@8>".pickRestart(BASS)*\/)`. Upstream plays the rest, silence; the selector waits in the comment
 * and comes back as it was. `from` and `to` span the rest and its comment, `selector` the kept `"<...>".pickRestart(X)`.
 */
export interface OffSelector {
	from: number;
	to: number;
	selector: { from: number; to: number };
}

/** Every `"~"/*off "<...>".pickRestart(X)*\/` of the song. A comment that holds anything else is not one. */
export function offSelectors(code: string): OffSelector[] {
	const found: OffSelector[] = [];
	for (let at = code.indexOf(OFF_OPEN); at >= 0; at = code.indexOf(OFF_OPEN, at + 1)) {
		const from = at + OFF_OPEN.length;
		const close = code.indexOf(OFF_CLOSE, from);
		if (close < 0) break;
		const node = parseExpression(code.slice(from, close));
		if (isSelectorCall(node)) found.push({ from: at, to: close + OFF_CLOSE.length, selector: { from: from + node.start, to: from + node.end } });
	}
	return found;
}

/** `"<...>".pickRestart(X)` written off, or undefined when it holds `*\/` and cannot go into a comment. */
export function offSelectorText(selector: string): string | undefined {
	return selector.includes(OFF_CLOSE) ? undefined : `${OFF_OPEN}${selector}${OFF_CLOSE}`;
}

/**
 * The song with every off selector read as on: the `"~"/*off ` before it and the `*\/` after it turned to spaces, so
 * every offset stays the same and an edit read from this text applies to the song itself. A song with none is returned
 * as it is.
 */
export const litCode = textMemo((code: string): string => {
	const found = offSelectors(code);
	if (!found.length) return code;
	let out = '';
	let at = 0;
	for (const off of found) {
		out += code.slice(at, off.from) + ' '.repeat(OFF_OPEN.length) + code.slice(off.from + OFF_OPEN.length, off.to - OFF_CLOSE.length);
		out += ' '.repeat(OFF_CLOSE.length);
		at = off.to;
	}
	return out + code.slice(at);
});

/** The part calls `part(...)`, the per-section lists of the older arrangement form (the template's demo.strudel). */
function arrangedByLists(expression: Node): boolean {
	let found = false;
	walk(expression, [], (node) => {
		if (node.type === 'CallExpression' && node.callee?.type === 'Identifier' && node.callee.name === 'part') found = true;
	});
	return found;
}

function clipsForm(code: string, program: Node, chain: number, call: GeneratorCall, selectorCall: Node): PartForm {
	const selector = miniOf(code, selectorCall.callee.object);
	const runs = selector && parseRuns(selector.text);
	if (!selector || !runs) return { form: 'other', reason: 'the selector of pickRestart is not one <...> list of clips and bar counts' };
	const lookup = selectorCall.arguments[0];
	const found: { node: Node; name?: string } | undefined = lookup?.type === 'Identifier' ? constObject(program, lookup.name) : lookup?.type === 'ObjectExpression' ? { node: lookup } : undefined;
	if (!found) return { form: 'other', reason: 'the clips of pickRestart are not an object of strings in the song' };
	const clips = entriesOf(code, found.node);
	if (!clips) return { form: 'other', reason: 'a key of the clips is not a plain name' };
	const placed = placeRuns(runs);
	const total = runs.reduce((sum, run) => sum + run.bars, 0);
	return { form: 'clips', clips: { chain, call, selector, runs: placed, total, clips, add: entrySpot(code, found.node), ...(found.name ? { name: found.name } : {}) } };
}

/** `const NAME = { ... }` at the top level of the song. */
function constObject(program: Node, name: string): { node: Node; name: string } | undefined {
	for (const statement of program.body ?? []) {
		if (statement.type !== 'VariableDeclaration') continue;
		for (const declarator of statement.declarations ?? []) {
			if (declarator.id?.type === 'Identifier' && declarator.id.name === name && declarator.init?.type === 'ObjectExpression') return { node: declarator.init, name };
		}
	}
	return undefined;
}

function entriesOf(code: string, object: Node): ClipEntry[] | undefined {
	const entries: ClipEntry[] = [];
	for (const property of object.properties ?? []) {
		if (property.type !== 'Property' || property.computed || property.kind !== 'init') return undefined;
		const keyNode = property.key;
		const key = keyNode.type === 'Identifier' ? keyNode.name : keyNode.type === 'Literal' ? String(keyNode.value) : undefined;
		if (key === undefined) return undefined;
		const literal = miniOf(code, property.value);
		const strings = literal ? undefined : drumStringsOf(code, property.value);
		entries.push({ key, keyFrom: keyNode.start, keyTo: keyNode.end, ...(literal ? { literal } : {}), ...(strings ? { strings } : {}) });
	}
	return entries;
}

/** Where a new entry goes: after the last one, on its own line when the object spans lines. */
function entrySpot(code: string, object: Node): EntrySpot {
	const last = object.properties?.at(-1);
	if (!last) return { at: object.start + 1, before: ' ', after: ' ' };
	const tail = code.slice(last.end, object.end - 1);
	const comma = /^\s*,/.exec(tail);
	const multiline = code.slice(object.start, object.end).includes('\n');
	const lineStart = code.lastIndexOf('\n', last.start) + 1;
	const indent = /^[ \t]*/.exec(code.slice(lineStart))?.[0] ?? '';
	if (comma) return { at: last.end + comma[0].length, before: multiline ? `\n${indent}` : ' ', after: ',' };
	return { at: last.end, before: multiline ? `,\n${indent}` : ', ', after: '' };
}

/** The start of the line of `offset`, moved up over the comment lines right above it (`// @color`, a part's notes). */
export function commentsAbove(code: string, offset: number): number {
	let at = code.lastIndexOf('\n', offset - 1) + 1;
	while (at > 0) {
		const previous = code.lastIndexOf('\n', at - 2) + 1;
		if (!/^\s*\/\//.test(code.slice(previous, at - 1))) break;
		at = previous;
	}
	return at;
}

/** The selector of every `"<...>".pickRestart(NAME)` of the song: all the parts that pick from the clips object `name`. */
export function selectorsPicking(song: string, name: string): Literal[] {
	const code = litCode(song);
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		// Code that does not parse has no selectors to read; the gesture that asks was read from the same text.
		return [];
	}
	const found: Literal[] = [];
	walk(program, [], (node) => {
		const lookup = isSelectorCall(node) ? node.arguments[0] : undefined;
		if (lookup?.type !== 'Identifier' || lookup.name !== name) return;
		const selector = miniOf(code, node.callee.object);
		if (selector) found.push(selector);
	});
	return found;
}

/**
 * Where the selectors of a song change from one run to the next, for a song with no `arrange()` and no `// @length`:
 * the bar numbers, the song's length last, and where the first selector is written. Our clip form, and the forms of
 * other authors (partRuns.ts): array and head-of-chain selectors, and masks of 0 and 1 runs.
 */
export function selectorBounds(song: string): { bounds: number[]; at: number } | undefined {
	const code = litCode(song);
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		return undefined;
	}
	const bounds = new Set<number>();
	let at: number | undefined;
	walk(program, [], (node) => {
		if (!isSelectorCall(node)) return;
		const runs = parseRuns(miniOf(code, node.callee.object)?.text ?? '');
		if (!runs) return;
		at ??= node.start;
		for (const run of placeRuns(runs)) bounds.add(run.start + run.bars);
	});
	walk(program, [], (node) => {
		if (node.type !== 'CallExpression' || !isPartArrange(code, node)) return;
		const runs = arrangeForm(code, node)?.runs ?? [];
		if (!runs.every((run) => Number.isInteger(run.bars))) return;
		at = Math.min(at ?? node.start, node.start);
		for (const run of placeSelector(runs)) bounds.add(run.start + run.bars);
	});
	for (const found of songSelectors(song)) {
		// A selector sped up (`<0 1>*2`) changes inside a bar: its runs are no sections of whole bars.
		if (!found.selector.runs.every((run) => Number.isInteger(run.bars))) continue;
		at = Math.min(at ?? found.at, found.at);
		for (const run of placeSelector(found.selector.runs)) bounds.add(run.start + run.bars);
	}
	if (at === undefined) return undefined;
	return { bounds: [...bounds].sort((a, b) => a - b), at };
}
