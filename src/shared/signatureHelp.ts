// The call the cursor is typing in and the function names to offer, for both editors: VS Code's text editor (signature
// help and completion providers) and the Strudel editor (a tooltip, src/webview/signatureHelp.ts). Pure, so the two say
// the same.
//
// To change the behavior, add a case to signatureHelp.test.ts first.
import type { FunctionDoc } from './catalog.ts';
import { inStringOrComment, signature } from './functionHelp.ts';

/** The call whose parentheses hold the cursor: `lpf` of `.lpf(800, |`. */
export interface CallAt {
	name: string;
	/** Where the name starts. */
	from: number;
	/** Where its `(` is: the same call while it stays put. */
	open: number;
	/** Which argument the cursor is in, from 0: the commas before it at the call's own level. */
	argument: number;
	/** Written as a method, `.lpf(`, not as `note(`. */
	method: boolean;
}

/** Words before `(` that open a statement, not a call. */
const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'typeof', 'await', 'new']);

interface Open {
	char: string;
	at: number;
	commas: number;
}

/**
 * Where the string that opens at `start` ends: its closing quote, or for `'` and `"` the end of the line when it is not
 * closed. A template literal is read as one string, `${...}` included.
 */
function stringEnd(text: string, start: number): number {
	const quote = text[start];
	for (let i = start + 1; i < text.length; i++) {
		const c = text[i];
		if (c === '\\') i++;
		else if (c === quote) return i;
		else if (c === '\n' && quote !== '`') return i;
	}
	return text.length;
}

/** The brackets open at `offset`, innermost last. Undefined when `offset` is in a comment. */
function openBrackets(text: string, offset: number): Open[] | undefined {
	const stack: Open[] = [];
	let i = 0;
	while (i < offset) {
		const c = text[i];
		if (c === '/' && text[i + 1] === '/') {
			const end = text.indexOf('\n', i);
			if (end < 0 || end >= offset) return undefined;
			i = end;
			continue;
		}
		if (c === '/' && text[i + 1] === '*') {
			const end = text.indexOf('*/', i + 2);
			if (end < 0 || end + 2 > offset) return undefined;
			i = end + 2;
			continue;
		}
		if (c === '"' || c === "'" || c === '`') {
			const end = stringEnd(text, i);
			// The cursor is in a string argument (`s("bd |`): the call around it still counts.
			if (end >= offset) break;
			i = end + 1;
			continue;
		}
		if (c === '(' || c === '[' || c === '{') stack.push({ char: c, at: i, commas: 0 });
		else if (c === ')' || c === ']' || c === '}') stack.pop();
		else if (c === ',') {
			const inner = stack[stack.length - 1];
			if (inner) inner.commas++;
		}
		i++;
	}
	return stack;
}

/** The name written right before `(` at `open`, and whether a `.` comes before it. */
function nameBefore(text: string, open: number): { name: string; from: number; method: boolean } | undefined {
	let to = open;
	while (to > 0 && /[ \t]/.test(text.charAt(to - 1))) to--;
	let from = to;
	while (from > 0 && /[\w$]/.test(text.charAt(from - 1))) from--;
	const name = text.slice(from, to);
	if (!name || /^\d/.test(name) || KEYWORDS.has(name)) return undefined;
	let before = from;
	while (before > 0 && /\s/.test(text.charAt(before - 1))) before--;
	return { name, from, method: text[before - 1] === '.' };
}

/**
 * The innermost named call around `offset`. A bracket inside the call (`arrange([4, a], |`) or a nameless group is looked
 * through to the call that holds it; commas inside it do not count for the call.
 */
export function callAt(text: string, offset: number): CallAt | undefined {
	const stack = openBrackets(text, offset);
	if (!stack) return undefined;
	for (let k = stack.length - 1; k >= 0; k--) {
		const open = stack[k];
		if (open?.char !== '(') continue;
		const name = nameBefore(text, open.at);
		if (name) return { name: name.name, from: name.from, open: open.at, argument: open.commas, method: name.method };
	}
	return undefined;
}

/** One parameter of a signature and where its name is in the label. */
export interface SignatureParam {
	name: string;
	type: string;
	description: string;
	from: number;
	to: number;
}

/** `lpf(frequency)` and where each parameter's name sits in it, for highlighting the one being typed. */
export function signatureParts(doc: FunctionDoc): { label: string; params: SignatureParam[] } {
	const label = signature(doc);
	let at = doc.name.length + 1;
	const params: SignatureParam[] = [];
	for (const p of doc.params ?? []) {
		if (!p.name) continue;
		params.push({ name: p.name, type: p.type ?? '', description: p.description ?? '', from: at, to: at + p.name.length });
		at += p.name.length + 2;
	}
	return { label, params };
}

/** The parameter the argument stands for. Undefined past the last one: the reference does not say what it is. */
export function activeParam(doc: FunctionDoc, argument: number): number | undefined {
	const count = (doc.params ?? []).filter((p) => p.name).length;
	return argument < count ? argument : undefined;
}

/** Where a function name is being typed: the part typed so far and whether it follows a `.`. */
export interface CompletionAt {
	from: number;
	prefix: string;
	method: boolean;
}

/** Characters after which an expression starts, so a bare function (`note(`, `stack(`) may follow. */
const EXPRESSION_START = new Set(['(', '[', '{', ',', ';', ':', '=', '!', '&', '|', '?', '+', '-', '*', '/', '%', '<', '>']);

/**
 * Does the `.` at `dot` follow a value, so a method comes after it? A name, a call, a string, also on the line before
 * (`note("c")\n  .lpf`). Not after a number or where an expression starts: `.4` is a number being typed.
 */
function afterValue(text: string, dot: number): boolean {
	let end = dot;
	while (end > 0 && /\s/.test(text.charAt(end - 1))) end--;
	const c = text[end - 1];
	if (c === undefined) return false;
	if (/[)\]"'`]/.test(c)) return true;
	let start = end;
	while (start > 0 && /[\w$]/.test(text.charAt(start - 1))) start--;
	return start < end && !/^\d+$/.test(text.slice(start, end));
}

/**
 * The name being typed at `offset`, after a `.` or where an expression starts (a line's start, `(`, `,`, `$x: `...).
 * Undefined in a string, a comment, a number, or right after a value (`note("c") n`).
 */
export function completionAt(text: string, offset: number): CompletionAt | undefined {
	let from = offset;
	while (from > 0 && /[\w$]/.test(text.charAt(from - 1))) from--;
	const prefix = text.slice(from, offset);
	if (/^\d/.test(prefix) || inStringOrComment(text, from)) return undefined;
	let before = from;
	while (before > 0 && /[ \t]/.test(text.charAt(before - 1))) before--;
	// Empty at the start of the text, where `before === 0` decides.
	const c = text.charAt(before - 1);
	if (c === '.') return afterValue(text, before - 1) ? { from, prefix, method: true } : undefined;
	if (before === 0 || c === '\n' || c === '\r' || EXPRESSION_START.has(c)) return { from, prefix, method: false };
	return undefined;
}

/** A function name to offer: the name or one of its synonyms. */
export interface FunctionCompletion {
	label: string;
	doc: FunctionDoc;
	synonym: boolean;
}

/**
 * The functions whose name or synonym starts with `prefix` (any case), best first: an exact name, then names, then
 * synonyms, each in alphabetical order. A label that two functions share is offered once, for the first.
 */
export function completeFunctions(docs: readonly FunctionDoc[], prefix: string): FunctionCompletion[] {
	const lower = prefix.toLowerCase();
	const seen = new Set<string>();
	const found: (FunctionCompletion & { rank: number })[] = [];
	const offer = (label: string, doc: FunctionDoc, synonym: boolean) => {
		if (seen.has(label) || label.startsWith('_') || !label.toLowerCase().startsWith(lower)) return;
		seen.add(label);
		found.push({ label, doc, synonym, rank: label === prefix ? 0 : synonym ? 2 : 1 });
	};
	for (const doc of docs) offer(doc.name, doc, false);
	for (const doc of docs) for (const s of doc.synonyms ?? []) offer(s, doc, true);
	found.sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
	return found.map(({ label, doc, synonym }) => ({ label, doc, synonym }));
}
