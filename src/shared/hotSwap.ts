// Sound hot-swap: the Browser locks to the sound under the cursor, and Up and Down put the next sound of the
// same kind in its place while the song plays. Pure rules, no VS Code: where the token is, which items can take its
// place, and the edits that put one in. The host (src/extension/hotSwap.ts) keeps the lock and writes the edits.
import { machineOf } from './rack/machines.ts';
import type { CatalogItem } from './catalog.ts';

/** One string of a line, with the call it is the first argument of (`s`, `sound`, `bank`) and its text bounds. */
interface LineString {
	call?: string;
	/** Offsets in the code of the first and last character inside the quotes. */
	from: number;
	to: number;
}

/** A piece of a string that can be replaced: its offsets in the code and its text. */
export interface TokenSpan {
	from: number;
	to: number;
	text: string;
}

/**
 * What a hot-swap is locked to. `kind` says which token the cursor was on: a sound name of `s("...")` or `sound("...")`
 * (`word`), or the name of `.bank("...")` (`bank`). Both are kept when the chain has both, as a step may change both:
 * `s("bd*4").bank("RolandTR909")` stepping to the 808's kick writes `RolandTR808` and keeps `bd`.
 */
export interface SwapToken {
	kind: 'sound' | 'bank';
	/** The sound name, without its `:n` variation. Undefined when locked on a bank with no `s("...")` in sight. */
	word?: TokenSpan;
	bank?: TokenSpan;
}

/** A word of mini-notation that names a sound: letters, digits, `_` and `-`. `:3` after it is the variation, kept. */
const WORD = /[A-Za-z0-9_-]/;

/** The strings of the line around `offset`, each with the call that holds it. Comments end the scan. */
function lineStrings(code: string, lineStart: number, lineEnd: number): LineString[] {
	const found: LineString[] = [];
	let i = lineStart;
	while (i < lineEnd) {
		const char = code[i];
		if (char === '/' && code[i + 1] === '/') break;
		if (char === '"' || char === "'" || char === '`') {
			const open = i;
			let close = i + 1;
			while (close < lineEnd && code[close] !== char) close += code[close] === '\\' ? 2 : 1;
			const call = /([A-Za-z_$][\w$]*)\s*\(\s*$/.exec(code.slice(lineStart, open))?.[1];
			found.push({ call, from: open + 1, to: Math.min(close, lineEnd) });
			i = close + 1;
			continue;
		}
		i++;
	}
	return found;
}

/** The line that holds `offset`: its start and end offsets. */
function lineBounds(code: string, offset: number): { start: number; end: number } {
	const start = code.lastIndexOf('\n', offset - 1) + 1;
	const next = code.indexOf('\n', offset);
	return { start, end: next < 0 ? code.length : next };
}

/** The sound word at `offset` in a string, or the nearest one to its left, else the first one. */
function wordIn(code: string, string: LineString, offset?: number): TokenSpan | undefined {
	const spans: TokenSpan[] = [];
	for (let i = string.from; i < string.to; ) {
		if (!WORD.test(code[i] ?? '')) {
			i++;
			continue;
		}
		let end = i;
		while (end < string.to && WORD.test(code[end] ?? '')) end++;
		// `~` and `-` alone are rests, numbers alone are not sounds.
		const text = code.slice(i, end);
		if (/[A-Za-z]/.test(text) && text !== '-') spans.push({ from: i, to: end, text });
		// Skip the variation `:3`, it is not a word of its own.
		if (code[end] === ':') {
			end++;
			while (end < string.to && /[0-9]/.test(code[end] ?? '')) end++;
		}
		i = end;
	}
	if (!spans.length) return undefined;
	if (offset === undefined) return spans[0];
	return spans.find((s) => offset >= s.from && offset <= s.to) ?? [...spans].reverse().find((s) => s.to <= offset) ?? spans[0];
}

/**
 * The lines of the statement that holds `offset`: up while a line starts with `.` (the chain goes on from above), and
 * down while the next line starts with `.`. Strudel chains are written one call per line, so this finds `.bank()` on
 * the line under `s("bd*4")`.
 */
function chainLines(code: string, offset: number): { start: number; end: number }[] {
	const here = lineBounds(code, offset);
	const lines = [here];
	let line = here;
	while (line.start > 0 && /^\s*\./.test(code.slice(line.start, line.end))) {
		line = lineBounds(code, line.start - 1);
		lines.unshift(line);
	}
	line = here;
	while (line.end < code.length) {
		const next = lineBounds(code, line.end + 1);
		if (!/^\s*\./.test(code.slice(next.start, next.end))) break;
		lines.push(next);
		line = next;
	}
	return lines;
}

/**
 * The token a hot-swap locks to at `offset`: the sound word or the bank name under the cursor. With the cursor
 * elsewhere on a part's line, the first word of its `s("...")`. Undefined when the line has neither.
 */
export function swapTokenAt(code: string, offset: number): SwapToken | undefined {
	const strings = chainLines(code, offset).flatMap((line) => lineStrings(code, line.start, line.end));
	const sounds = strings.filter((s) => s.call === 's' || s.call === 'sound');
	const banks = strings.filter((s) => s.call === 'bank');
	const under = strings.find((s) => offset >= s.from && offset <= s.to);
	const bankOf = (string?: LineString): TokenSpan | undefined => string && { from: string.from, to: string.to, text: code.slice(string.from, string.to) };
	if (under?.call === 'bank') {
		const word = sounds[0] ? wordIn(code, sounds[0]) : undefined;
		return { kind: 'bank', bank: bankOf(under), word };
	}
	const soundString = under && (under.call === 's' || under.call === 'sound') ? under : sounds[0];
	const word = soundString && wordIn(code, soundString, under === soundString ? offset : undefined);
	if (word) return { kind: 'sound', word, bank: bankOf(banks[0]) };
	if (banks.length) return { kind: 'bank', bank: bankOf(banks[0]) };
	return undefined;
}

/** The item a token names now: `<bank>_<word>` when the chain has a bank, else the word. Case does not matter. */
export function currentItem(items: CatalogItem[], token: SwapToken): CatalogItem | undefined {
	const word = token.word?.text.toLowerCase();
	// The items have a drum machine by its full name; a kit that is really called by the short one comes first.
	for (const bank of token.bank ? [token.bank.text, machineOf(token.bank.text)?.bank] : []) {
		const banked = bank && items.find((item) => item.kind === 'sound' && item.bank?.toLowerCase() === bank.toLowerCase() && (!word || item.label.toLowerCase() === word));
		if (banked) return banked;
	}
	if (token.bank && !word) return undefined;
	return word ? items.find((item) => item.kind === 'sound' && item.sound?.toLowerCase() === word) : undefined;
}

const roleOf = (item: CatalogItem | undefined) => item?.tags.find((tag) => tag.startsWith('Drums/'));

/**
 * The items a hot-swap steps through, in the Browser's order (by group, then by name), with the current one among
 * them. A bank: one item per bank that has the same sound (the banks with a `bd`). A sound: the sounds of the same
 * drum role (every kick); with a bank on the chain only banked ones, as a plain sample cannot go into `.bank()`. A sound
 * without a drum role: the sounds of its category and group (the synths, the soundfonts, one sample pack).
 */
export function swapCandidates(items: CatalogItem[], token: SwapToken): CatalogItem[] {
	const sounds = items.filter((item) => item.kind === 'sound' && item.sound);
	const current = currentItem(sounds, token);
	let list: CatalogItem[];
	if (token.kind === 'bank') {
		const word = (token.word?.text ?? current?.label)?.toLowerCase();
		const seen = new Set<string>();
		list = sounds.filter((item) => {
			if (!item.bank || seen.has(item.bank.toLowerCase())) return false;
			// Without a word, any sound of the bank stands for it: its first one.
			if (word && item.label.toLowerCase() !== word) return false;
			seen.add(item.bank.toLowerCase());
			return true;
		});
	} else {
		const role = roleOf(current) ?? roleFromName(token.word?.text);
		if (role) list = sounds.filter((item) => item.tags.includes(role) && (!token.bank || item.bank));
		else if (current) list = sounds.filter((item) => item.category === current.category && item.group === current.group);
		else list = [];
	}
	return [...list].sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
}

/** The drum role of a short drum name, for a sound the list does not hold (yet): `bd` is a kick. */
function roleFromName(word: string | undefined): string | undefined {
	const parts: Record<string, string> = { bd: 'Kick', sd: 'Snare', hh: 'Hihat', oh: 'Hihat', cp: 'Clap', rim: 'Rim', lt: 'Tom', mt: 'Tom', ht: 'Tom', cr: 'Cymbal', rd: 'Cymbal' };
	const part = word && parts[word.toLowerCase()];
	return part ? `Drums/${part}` : undefined;
}

/** An edit of the code, as offsets in it. */
export interface SwapEdit {
	from: number;
	to: number;
	insert: string;
}

/**
 * What putting `item` in the token's place writes: the word and the bank as they should read after it. A banked item on
 * a chain with a bank changes the bank and gives the short name; without a bank on the chain, the full name
 * (`rolandtr808_bd`) plays the same. A bank lock changes only the bank.
 */
export function swapTexts(token: SwapToken, item: CatalogItem): { word?: string; bank?: string } {
	if (token.kind === 'bank') return { bank: item.bank };
	if (token.bank && item.bank) return { word: item.label, bank: item.bank };
	return { word: item.sound };
}

/**
 * The edits that make the token read `texts`, and the token as it is after them (its offsets move when a name gets
 * longer or shorter). Edits are sorted from the end, so each one's offsets are those of the code before any of them.
 */
export function swapEdits(token: SwapToken, texts: { word?: string; bank?: string }): { edits: SwapEdit[]; token: SwapToken } {
	const changes: { span: 'word' | 'bank'; edit: SwapEdit }[] = [];
	if (token.word && texts.word !== undefined && texts.word !== token.word.text) changes.push({ span: 'word', edit: { from: token.word.from, to: token.word.to, insert: texts.word } });
	if (token.bank && texts.bank !== undefined && texts.bank !== token.bank.text) changes.push({ span: 'bank', edit: { from: token.bank.from, to: token.bank.to, insert: texts.bank } });
	const after: SwapToken = { kind: token.kind, word: token.word && { ...token.word }, bank: token.bank && { ...token.bank } };
	// Each change moves the spans that come after it.
	for (const { span, edit } of changes) {
		const delta = edit.insert.length - (edit.to - edit.from);
		for (const name of ['word', 'bank'] as const) {
			const target = after[name];
			if (!target) continue;
			if (name === span) {
				target.to = target.from + edit.insert.length;
				target.text = edit.insert;
			} else if (target.from >= edit.to) {
				target.from += delta;
				target.to += delta;
			}
		}
	}
	// Offsets of the second change were moved by the first: give both as offsets of the code before them.
	return { edits: changes.map((c) => c.edit).sort((a, b) => b.from - a.from), token: after };
}

/** Applies edits sorted from the end (as swapEdits gives them). */
export function applySwapEdits(code: string, edits: SwapEdit[]): string {
	let out = code;
	for (const edit of [...edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

/** The name a badge shows for a token: the sound word, or the bank on a bank lock. */
export function swapLabel(token: SwapToken): string {
	if (token.kind === 'bank') return token.bank?.text ?? '';
	return token.word?.text ?? '';
}
