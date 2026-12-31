// The names a song gives itself at its top level (`const BASS = ...`, `const bend = (f, p) => ...`), for the completion,
// the signature and the hover of both editors. A scan and no parser: it is asked while a line is half typed.
//
// To change the behavior, add a case to songNames.test.ts first.
import type { FunctionDoc } from './catalog.ts';
import { withoutComments } from './diagnostic.ts';
import { blankStrings } from './errorWords.ts';
import { textMemo } from './textMemo.ts';

export interface SongName extends FunctionDoc {
	/** It takes arguments: completed with its parentheses. */
	callable: boolean;
	from: number;
}

const DEFINITION = /^(?:(?:const|let|var)[ \t]+([A-Za-z_$][\w$]*)[ \t]*=(?!=)|(?:async[ \t]+)?function[ \t]+([A-Za-z_$][\w$]*)[ \t]*(?=\())/gm;
const LONGEST_LINE = 160;

/** Where the bracket at `open` is closed. */
function closing(text: string, open: number): number | undefined {
	let depth = 0;
	for (let i = open; i < text.length; i++) {
		if ('([{'.includes(text[i]!)) depth++;
		else if (')]}'.includes(text[i]!) && --depth === 0) return i;
	}
	return undefined;
}

/** `f, p = 2, { a, b }` as its parameters, without their defaults. */
function split(list: string): string[] {
	const params = [''];
	let depth = 0;
	for (const sign of list) {
		if ('([{'.includes(sign)) depth++;
		else if (')]}'.includes(sign)) depth--;
		if (sign === ',' && depth === 0) params.push('');
		else params[params.length - 1] += sign;
	}
	return params.map((param) => param.replace(/=.*$/s, '').trim()).filter(Boolean);
}

/** The parameters of the function that starts at `at`, or undefined when no function does. */
function paramsAt(plain: string, at: number, declared: boolean): string[] | undefined {
	const start = /^\s*(?:async\s*)?(?:([A-Za-z_$][\w$]*)\s*=>|\()/.exec(plain.slice(at));
	if (!start) return undefined;
	if (start[1]) return [start[1]];
	const open = at + start[0].length - 1;
	const close = closing(plain, open);
	if (close === undefined || !(declared || /^\s*=>/.test(plain.slice(close + 1)))) return undefined;
	return split(plain.slice(open + 1, close));
}

export const songNames: (text: string) => readonly SongName[] = textMemo((text: string): SongName[] => {
	const plain = blankStrings(withoutComments(text));
	const names = new Map<string, SongName>();
	for (const found of plain.matchAll(DEFINITION)) {
		const name = (found[1] ?? found[2])!;
		const params = paramsAt(plain, found.index + found[0].length, !!found[2]);
		const lineEnd = text.indexOf('\n', found.index);
		const line = text.slice(found.index, lineEnd < 0 ? undefined : lineEnd).trim();
		names.set(name, {
			name,
			callable: !!params,
			from: found.index + found[0].indexOf(name),
			description: `Line ${text.slice(0, found.index).split('\n').length} of this song: ${line.length > LONGEST_LINE ? `${line.slice(0, LONGEST_LINE)}...` : line}`,
			...(params ? { params: params.map((param) => ({ name: param, type: '', description: '' })) } : {}),
		});
	}
	return [...names.values()];
});

/** `bend(f, p)`, or the bare name of what is no function. */
export const nameHead = (name: SongName): string => (name.callable ? `${name.name}(${(name.params ?? []).map((param) => param.name).join(', ')})` : name.name);
