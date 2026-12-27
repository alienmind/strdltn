// Help on a Strudel function under the pointer, in both editors: what it does, its parameters, and an example, from
// upstream's reference (`dist/functions.json`, FunctionDoc in catalog.ts). Pure, so the text editor's hover and the
// Strudel editor's tooltip say the same.
//
// To change the behavior, add a case to functionHelp.test.ts first.
import type { FunctionDoc } from './catalog.ts';

/** The name under `offset`: letters, digits, `_` and `$`, and where it is. Undefined on anything else. */
export function wordAt(text: string, offset: number): { name: string; from: number; to: number } | undefined {
	const isWord = (c: string | undefined) => !!c && /[\w$]/.test(c);
	let from = offset;
	let to = offset;
	while (from > 0 && isWord(text[from - 1])) from--;
	while (to < text.length && isWord(text[to])) to++;
	if (from === to || /^\d/.test(text[from] ?? '')) return undefined;
	return { name: text.slice(from, to), from, to };
}

/** Is the name at `from..to` inside a string or a comment of the line? Then it is a word of a pattern or prose. */
export function inStringOrComment(text: string, from: number): boolean {
	const lineStart = text.lastIndexOf('\n', from - 1) + 1;
	let quote: string | undefined;
	for (let i = lineStart; i < from; i++) {
		const c = text[i];
		if (quote) {
			if (c === '\\') i++;
			else if (c === quote) quote = undefined;
		} else if (c === '"' || c === "'" || c === '`') quote = c;
		else if (c === '/' && text[i + 1] === '/') return true;
		else if (c === '/' && text[i + 1] === '*') {
			const end = text.indexOf('*/', i + 2);
			if (end < 0 || end >= from) return true;
			i = end + 1;
		}
	}
	return !!quote;
}

/** The doc of a function by its name or one of its synonyms (`cutoff` finds `lpf`). */
export function findFunction(docs: readonly FunctionDoc[], name: string): FunctionDoc | undefined {
	const own = docs.find((doc) => doc.name === name);
	// Upstream lists some synonyms as functions of their own with no text (`cutoff` in @strudel/core 1.2.6): the
	// function that names it as a synonym says what it does.
	const empty = own && !own.description.trim() && !own.params?.length;
	return (empty ? undefined : own) ?? docs.find((doc) => doc.synonyms?.includes(name)) ?? own;
}

/** `lpf(frequency)`: the name and its parameters, as a call. */
export function signature(doc: FunctionDoc): string {
	return `${doc.name}(${(doc.params ?? []).map((p) => p.name).filter(Boolean).join(', ')})`;
}

/** The help as Markdown: the call, the synonyms, the description, the parameters and the example. */
export function helpMarkdown(doc: FunctionDoc, asked?: string): string {
	const parts = [['```js', signature(doc), '```'].join('\n')];
	const others = (doc.synonyms ?? []).filter((s) => s !== asked);
	if (asked && asked !== doc.name) others.unshift(doc.name);
	if (others.length) parts.push(`Also: ${others.map((s) => `\`${s}\``).join(', ')}`);
	if (doc.description) parts.push(doc.description);
	const params = (doc.params ?? []).filter((p) => p.name);
	if (params.length) parts.push(params.map((p) => `- \`${p.name}\`${p.type ? ` *${p.type}*` : ''}${p.description ? `: ${p.description}` : ''}`).join('\n'));
	if (doc.example) parts.push(['Example:', '```js', doc.example, '```'].join('\n'));
	return parts.join('\n\n');
}
