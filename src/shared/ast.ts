// A song's code read as a tree by acorn, for every module of src/shared/ that reads or writes code from its structure.

import { type Comment, type Options, parse } from 'acorn';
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
 * Parse counters for the performance harness: `calls` asks for a tree, `parses` runs acorn on a whole song. Kept on
 * the global so a measuring driver or a DevTools probe reads them without an API.
 */
interface ParseCounter {
	calls: number;
	parses: number;
	/** `readChains` asked, and run. */
	models: number;
	modelRuns: number;
}
export const parseCounter: ParseCounter = ((globalThis as { __strdltnParse?: ParseCounter }).__strdltnParse ??= { calls: 0, parses: 0, models: 0, modelRuns: 0 });
const counter = parseCounter;

/**
 * One tree per text, shared by every reader. The readers only read the tree: one that changed a node would change it
 * for all of them.
 */
const songTree = textMemo((code: string): AstNode => {
	counter.parses++;
	return parse(code, SONG_PARSE);
}, 8);

const songWithComments = textMemo((code: string): { program: AstNode; comments: Comment[] } => {
	counter.parses++;
	const comments: Comment[] = [];
	const program = parse(code, { ...SONG_PARSE, onComment: comments });
	return { program, comments };
}, 2);

/** The tree of a song. Throws on code that does not parse. */
export function parseSong(code: string): AstNode {
	counter.calls++;
	return songTree(code);
}

/** The tree of a song with its comments. Throws on code that does not parse. */
export function parseSongWithComments(code: string): { program: AstNode; comments: Comment[] } {
	counter.calls++;
	return songWithComments(code);
}
