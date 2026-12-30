// A tag comment of a part: `// @<tag> <value>` in the comment lines right above the part (`// @color coral`,
// `// @drums bd sd hh`). It holds what a part has and Strudel has no form for. Other `//` lines may sit between it and
// the part; an empty line or a line of code ends the part's comments.

export interface TagComment {
	value: string;
	/** Start of the comment's line in `\n`-normalized code. */
	lineFrom: number;
	/** End of the line, without its `\n`. */
	lineTo: number;
}

/** A whole line that is `// @<tag> <value>`, with the value as its group. */
export const tagLine = (tag: string) => new RegExp(`^[ \\t]*\\/\\/[ \\t]*@${tag}[ \\t]+(.+?)[ \\t]*$`, 'di');

/** The first `// @<tag> <value>` above the part that starts at `statementStart` whose value `accept` takes. */
export function findTagComment(code: string, statementStart: number, tag: string, accept: (value: string) => boolean = () => true): TagComment | undefined {
	const line = tagLine(tag);
	let lineStart = code.lastIndexOf('\n', statementStart - 1) + 1;
	while (lineStart > 0) {
		const prevEnd = lineStart - 1;
		const prevStart = code.lastIndexOf('\n', prevEnd - 1) + 1;
		const text = code.slice(prevStart, prevEnd);
		if (!text.trim().startsWith('//')) return undefined;
		const value = line.exec(text)?.[1];
		if (value !== undefined && accept(value)) return { value, lineFrom: prevStart, lineTo: prevEnd };
		lineStart = prevStart;
	}
	return undefined;
}

/** The edit that writes `// @<tag> <value>` above the part (a new line in the part's indent), or takes it out. */
export function tagCommentEdit(code: string, statementStart: number, tag: string, value: string | undefined, existing = findTagComment(code, statementStart, tag)): { from: number; to: number; insert: string } | undefined {
	if (value === undefined) {
		if (!existing) return undefined;
		const end = existing.lineTo < code.length && code[existing.lineTo] === '\n' ? existing.lineTo + 1 : existing.lineTo;
		return { from: existing.lineFrom, to: end, insert: '' };
	}
	if (existing) {
		const indent = /^[ \t]*/.exec(code.slice(existing.lineFrom, existing.lineTo))?.[0] ?? '';
		const replacement = `${indent}// @${tag} ${value}`;
		if (code.slice(existing.lineFrom, existing.lineTo) === replacement) return undefined;
		return { from: existing.lineFrom, to: existing.lineTo, insert: replacement };
	}
	const lineStart = code.lastIndexOf('\n', statementStart - 1) + 1;
	const indent = /^[ \t]*/.exec(code.slice(lineStart, statementStart))?.[0] ?? '';
	return { from: lineStart, to: lineStart, insert: `${indent}// @${tag} ${value}\n` };
}
