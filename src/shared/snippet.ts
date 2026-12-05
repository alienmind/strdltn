// A snippet is a .strudel file with an optional header of comment lines. The header
// uses the form Strudel itself uses for the metadata of a song (`// @title ...`,
// `// @by ...`), so a snippet stays an ordinary Strudel file. We read two more fields,
// `@category` and `@tags`, and `@credits` for whose idea a snippet builds on.

export const CATEGORIES = ['drums', 'bass', 'melody', 'chords', 'texture', 'effect', 'function', 'song', 'visual'] as const;

export interface SnippetInfo {
	/** Path below the library folder, without the extension: `drums/four-on-the-floor`. */
	name: string;
	/** The folders of that path, `drums` or `drums/latin`. Empty for a file at the top. */
	folder: string;
	title: string;
	/** Header fields in the order they were written, without the title. */
	fields: { name: string; value: string }[];
	category?: string;
	/** The file without its header. This is what gets inserted and previewed. */
	code: string;
}

const FIELD = /^@(\w+)\s+(.*\S)\s*$/;
/** The older upstream form: `// "coastline" @by eddyflux`. */
const QUOTED_TITLE = /^"([^"]+)"\s*(?:@by\s+(.*\S))?\s*$/;

/**
 * One line of the top of a snippet file: the text of a comment, whether it goes on with the field above (indented under
 * it, or any line of a block comment) and whether a block comment is still open after it; or a blank line, or code.
 */
function headerLine(raw: string, inBlock: boolean): { content: string; continues: boolean; inBlock: boolean } | 'blank' | 'code' {
	let line = raw.trim();
	if (!inBlock && line.startsWith('/*')) {
		inBlock = true;
		line = line.slice(2).trim();
	}
	if (inBlock) {
		const end = line.indexOf('*/');
		const content = (end >= 0 ? line.slice(0, end) : line).replace(/^\*\s?/, '').trim();
		return { content, continues: true, inBlock: end < 0 };
	}
	if (line.startsWith('//')) return { content: line.slice(2).trim(), continues: /^\s{2,}\S/.test(line.slice(2)), inBlock: false };
	return line === '' ? 'blank' : 'code';
}

/**
 * Splits a file into header fields and code. The header is the run of comments at the
 * very top that carry `@name value` lines, as `//` lines or inside one block comment.
 * A top comment without any field is not a header and stays in the code. A value goes on
 * over the next `//` lines that are indented two spaces or more under it (`//   more`),
 * or over the next lines without `@` inside a block comment.
 */
export function parseSnippet(name: string, text: string): SnippetInfo {
	const lines = text.replace(/\r\n/g, '\n').split('\n');
	const fields: { name: string; value: string }[] = [];
	let title = '';
	let index = 0;
	let inBlock = false;
	/** Adds a continuation line to the field just read; undefined after anything else. */
	let open: ((more: string) => void) | undefined;
	for (; index < lines.length; index++) {
		const read = headerLine(lines[index] ?? '', inBlock);
		if (read === 'blank') continue;
		if (read === 'code') break;
		const { content, continues } = read;
		inBlock = read.inBlock;
		const field = FIELD.exec(content);
		const quoted = QUOTED_TITLE.exec(content);
		if (!field && continues && content !== '' && open) {
			// A long value written over several lines, so no line is longer than 100 characters.
			open(content);
			continue;
		}
		open = undefined;
		if (field) {
			const [, key = '', value = ''] = field;
			if (key === 'title') {
				title = value;
				open = (more) => (title += ` ${more}`);
			} else {
				const entry = { name: key, value };
				fields.push(entry);
				open = (more) => (entry.value += ` ${more}`);
			}
		} else if (quoted && !title) {
			title = quoted[1] ?? '';
			if (quoted[2]) fields.push({ name: 'by', value: quoted[2] });
		} else if (content !== '' && !inBlock) {
			// An ordinary comment. If no field came before it, the file has no header.
			if (!fields.length && !title) {
				index = 0;
				break;
			}
			break;
		}
	}
	const hasHeader = fields.length > 0 || title !== '';
	const code = (hasHeader ? lines.slice(index) : lines).join('\n').replace(/^\n+/, '').replace(/\n+$/, '');
	const cut = name.lastIndexOf('/');
	return {
		name,
		folder: cut >= 0 ? name.slice(0, cut) : '',
		title: title || name.slice(cut + 1),
		fields,
		category: fields.find((field) => field.name === 'category')?.value.toLowerCase(),
		code,
	};
}

/**
 * The text of a snippet file with its `@tags` line set to `tags`. The Browser writes tags
 * of a snippet here, in its own header, so they travel with the file. An existing line is
 * replaced in place; a new one goes after the last header line, or starts a header.
 * An empty list removes the line.
 */
export function setSnippetTags(text: string, tags: string[]): string {
	const eol = text.includes('\r\n') ? '\r\n' : '\n';
	const lines = text.split(/\r?\n/);
	const value = tags.join(', ');
	const tagLine = lines.findIndex((line) => /^\s*\/\/\s*@tags\b/.test(line));
	/** A `//` line indented under a field: the field goes on there (see parseSnippet). */
	const continuation = (line: string | undefined) => line !== undefined && /^\s*\/\/\s{2,}[^\s@]/.test(line);
	if (tagLine >= 0) {
		// Tags written over several lines become one line again.
		while (continuation(lines[tagLine + 1])) lines.splice(tagLine + 1, 1);
		if (value) lines[tagLine] = (lines[tagLine] ?? '').replace(/@tags\b.*$/, `@tags ${value}`);
		else lines.splice(tagLine, 1);
		return lines.join(eol);
	}
	if (!value) return text;
	let last = -1;
	for (const [i, text] of lines.entries()) {
		const line = text.trim();
		if (/^\/\/\s*@\w+/.test(line) || (last >= 0 && last === i - 1 && continuation(text))) last = i;
		else if (line === '' || line.startsWith('//')) continue;
		else break;
	}
	lines.splice(last + 1, 0, `// @tags ${value}`);
	return lines.join(eol);
}
