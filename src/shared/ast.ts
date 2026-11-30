// A song's code read as a tree by acorn, for every module of src/shared/ that reads or writes code from its structure.

import { type Options, parse } from 'acorn';

/**
 * A node of the tree. The readers walk it by property name (`node.callee.name`), which acorn's own types allow only
 * with a type guard at every step, so the tree is typed loosely here, once.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AstNode = any;

/** How a song is parsed: a script with top-level await, as Strudel's transpiler takes it. */
export const SONG_PARSE: Options = { ecmaVersion: 2022, allowAwaitOutsideFunction: true, sourceType: 'script' };

/** The tree of a song. Throws on code that does not parse. */
export function parseSong(code: string): AstNode {
	return parse(code, SONG_PARSE);
}
