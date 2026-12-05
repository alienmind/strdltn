// A header line of the song: a `// @name value` comment that says what has no Strudel form (`// @length 96`,
// `// @quantize 1bar`). One reader and one writer for all of them, so every header sits in the same place: after the
// comments the song starts with (its title, author, notes), before the code.

export type TextEdit = { from: number; to: number; insert: string };

/** The offset after the `//` lines the song starts with: 0 when it starts with code. */
export function afterLeadingComments(code: string): number {
	let at = 0;
	while (at < code.length) {
		const end = code.indexOf('\n', at);
		if (!/^\s*\/\//.test(code.slice(at, end < 0 ? code.length : end))) break;
		if (end < 0) return code.length;
		at = end + 1;
	}
	return at;
}

/**
 * The edit that sets the value of the header `header` matches (its first group) to `value`; none when it has it. A
 * song without the header gets `line` after its leading comments, unless `add` is false.
 */
export function headerEdits(code: string, header: RegExp, value: string, line: string, add = true): TextEdit[] {
	const match = header.exec(code);
	if (match) {
		const [whole, written = ''] = match;
		const from = match.index + whole.lastIndexOf(written);
		return written === value ? [] : [{ from, to: from + written.length, insert: value }];
	}
	if (!add) return [];
	const at = afterLeadingComments(code);
	return [{ from: at, to: at, insert: at === code.length && code.length && !code.endsWith('\n') ? `\n${line}` : `${line}\n` }];
}
