// What a person reads about an error of the code. The parser says "Unexpected token (3:0)" for a bracket missing in line 2:
// here the bracket and its line are named. Every other message is upstream's and stays as it is.
import { type ErrorPlace, locateError, withoutComments } from './diagnostic.ts';

export interface ExplainedError {
	message: string;
	place?: Pick<ErrorPlace, 'from' | 'to'>;
}

const PAIRS: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

export function explainError(code: string, error: { message?: string; pos?: unknown }): ExplainedError {
	const message = String(error.message ?? '');
	const { pos } = error;
	if (typeof pos !== 'number' || pos < 0 || pos > code.length) return { message, place: locateError(code, error) };
	const at = (from: number, words: string): ExplainedError => ({ message: `Line ${code.slice(0, from).split('\n').length}: ${words}`, place: { from, to: Math.min(code.length, from + 1) } });
	if (/^Unterminated (string|template)/.test(message)) return at(pos, `the ${/["'`]/.exec(code.slice(pos))?.[0] ?? 'quote'} is not closed`);
	if (!message.startsWith('Unexpected token')) return at(pos, message.replace(/ \(\d+:\d+\)$/, ''));
	const plain = blankStrings(withoutComments(code));
	const open = openBrackets(plain.slice(0, pos));
	const last = open.at(-1);
	const next = plain[pos] ?? '';
	if (PAIRS[next] && last === undefined) return at(pos, `there is one ${next} too many`);
	// A part that starts inside a bracket: the bracket was meant to end before it. In braces `b: 1` is a key.
	const startsPart = (plain[last ?? -1] === '{' ? /^$/ : /^(?:[\w$]+\s*:(?!:)|$)/).test(plain.slice(pos).trimEnd()) && !plain.slice(plain.lastIndexOf('\n', pos - 1) + 1, pos).trim();
	if (last !== undefined && (PAIRS[next] || startsPart)) return at(last, `the ${plain[last]} is not closed`);
	const word = /^(?:[\w$]+|["'`]|\S)/.exec(code.slice(pos))?.[0];
	return at(pos, word ? `a comma, a dot or an operator is missing before ${word}` : 'the code ends too early');
}

/** Every string turned into spaces between its quotes, so its brackets do not count. */
export const blankStrings = (code: string): string => code.replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1|`(?:\\.|[^\\`])*`/g, (text) => text.replace(/[^\n]/g, (sign, i: number) => (i === 0 || i === text.length - 1 ? sign : ' ')));

/** The offsets of the brackets still open at the end of `plain`. */
function openBrackets(plain: string): number[] {
	const open: number[] = [];
	for (let i = 0; i < plain.length; i++) {
		const sign = plain[i]!;
		if ('([{'.includes(sign)) open.push(i);
		else if (PAIRS[sign] && plain[open.at(-1) ?? -1] === PAIRS[sign]) open.pop();
	}
	return open;
}
