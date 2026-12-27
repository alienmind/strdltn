// A song's code read as a tree by acorn, for every module of src/shared/ that reads or writes code from its structure.

import { type Comment, type Options, parse, parseExpressionAt } from 'acorn';
import { textMemo } from './textMemo.ts';

/**
 * A node of the tree. The readers walk it by property name (`node.callee.name`), which acorn's own types allow only
 * with a type guard at every step, so the tree is typed loosely here, once.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AstNode = any;

/** How a song is parsed: a script with top-level await, as Strudel's transpiler takes it. */
export const SONG_PARSE: Options = { ecmaVersion: 2022, allowAwaitOutsideFunction: true, sourceType: 'script' };

/**
 * One tree per text, shared by every reader: after an edit the Faders, the Rack, the Arrangement and the clips all read
 * the same text. A reader only reads the tree; one that changed a node would change it for all of them.
 */
const songTree = textMemo((code: string): AstNode => parse(code, SONG_PARSE), { size: 8, shared: true });

const songWithComments = textMemo(
	(code: string): { program: AstNode; comments: Comment[] } => {
		const comments: Comment[] = [];
		const program = parse(code, { ...SONG_PARSE, onComment: comments });
		return { program, comments };
	},
	{ size: 2, shared: true },
);

/** The tree of a song. Throws on code that does not parse. Shared: read it, do not write into it. */
export function parseSong(code: string): AstNode {
	return songTree(code);
}

/** The tree of a song with its comments. Throws on code that does not parse. Shared: read it, do not write into it. */
export function parseSongWithComments(code: string): { program: AstNode; comments: Comment[] } {
	return songWithComments(code);
}

/** `text` as one expression and nothing after it, or undefined. Not cached: a piece of a song, not a song. */
export function parseExpression(text: string): AstNode | undefined {
	try {
		const node = parseExpressionAt(text, 0, SONG_PARSE);
		return text.slice(node.end).trim() === '' ? node : undefined;
	} catch {
		// Not an expression: the caller reads that as "not ours".
		return undefined;
	}
}
