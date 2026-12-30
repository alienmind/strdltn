// The calls of a part as the Rack reads them: the spine `a.b().c()` of its expression, and the block comments that hold
// calls (`/* .dist(2).distvol(.3) */`), which are bypassed cards.
import { type Comment, parse } from 'acorn';
import { type AstNode as Node, SONG_PARSE } from '../ast.ts';
import { type Followed, followedText } from '../follow.ts';

export interface SpineItem {
	name: string;
	dot: number;
	end: number;
	args: Node[];
	/** Added to every position of `args`: calls read out of a comment were parsed from its text alone. */
	shift: number;
	/** As `RackCall.followed`: the call is written in a const or a helper. */
	followed?: { text: string; after: number };
	/** The index of the bypassed comment that holds the call. */
	comment?: number;
}

export type Bypassed = { comment: Comment; items: SpineItem[] }[];

/** The calls of a spine `a.b().c()` in the order of the code, and what they hang on (`s("bd")`, `stack(...)`). */
export function spineOf(source: string, expression: Node, shift = 0, comment?: number): { root: Node; items: SpineItem[] } {
	const items: SpineItem[] = [];
	let node = expression;
	while (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) {
		const dot = source.lastIndexOf('.', node.callee.property.start);
		const { after } = node as Followed;
		const followed = after === undefined ? {} : { followed: { text: `.${node.callee.property.name}(${(node.arguments as Node[]).map((a) => followedText(source, a)).join(', ')})`, after } };
		items.push({ name: node.callee.property.name, dot: dot + shift, end: node.end + shift, args: node.arguments, shift, ...followed, ...(comment === undefined ? {} : { comment }) });
		node = node.callee.object;
	}
	return { root: node, items: items.reverse() };
}

/** Block comments that hold calls, `/* .dist(2).distvol(.3) *\/`, read as bypassed calls. */
function commentCalls(comment: { start: number; end: number; value: string }, index: number): SpineItem[] | undefined {
	const inner = comment.value;
	if (!/^\s*\.[A-Za-z_$][\w$]*\s*\(/.test(inner)) return undefined;
	const source = `x${inner}`;
	try {
		const program = parse(source, SONG_PARSE) as unknown as Node;
		const statement = program.body?.[0];
		if (program.body.length !== 1 || statement?.type !== 'ExpressionStatement') return undefined;
		const { root, items } = spineOf(source, statement.expression, comment.start + 2 - 1, index);
		return root?.type === 'Identifier' && root.name === 'x' && items.length ? items : undefined;
	} catch {
		// A comment of prose that starts like a call: not a bypassed card.
		return undefined;
	}
}

/** The comments of the part whose text is calls: inside it, or after its last call up to the next statement. */
export function bypassedOf(code: string, program: Node, statement: Node, comments: Comment[]): Bypassed {
	const next = (program.body as Node[]).find((s) => s.start >= statement.end)?.start ?? code.length;
	const bypassed: Bypassed = [];
	comments.forEach((comment) => {
		if (comment.type !== 'Block' || comment.start < statement.start || comment.start >= next) return;
		const found = commentCalls(comment, bypassed.length);
		if (found) bypassed.push({ comment, items: found });
	});
	return bypassed;
}
