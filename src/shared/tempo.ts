// The tempo of a song: the last top-level `setcpm(...)` or `setcps(...)`, read as beats a minute, and the edit of the
// BPM box of Music Controls. Cases are in chains.test.ts, with the rest of the model.
import { numberOf } from './chainWalk.ts';
import { type AstNode as Node, parseSong } from './ast.ts';
import { must } from './must.ts';

/**
 * The tempo a song sets. Strudel counts cycles, not beats: `setcpm(140/4)` is 140 BPM in
 * 4/4, as upstream's own documentation of `setcpm` says. With no call, the scheduler runs
 * at 0.5 cycles a second (`this.cps = 0.5` in cyclist.mjs of @strudel/core 1.2.6), so 120
 * BPM.
 */
export interface Tempo {
	/** Beats a minute at 4 beats a cycle, or undefined when the value is not a plain number (a slider, a pattern). */
	bpm?: number;
	/** The whole statement. */
	from: number;
	to: number;
}

const TEMPO_CALLS: Record<string, number> = { setcpm: 4, setCpm: 4, setcps: 240, setCps: 240 };

/** The last top-level `setcpm(...)` or `setcps(...)`; the last one is what the song plays at. */
export function findTempo(statements: Node[]): { statement: Node; bpm?: number } | undefined {
	for (let i = statements.length - 1; i >= 0; i--) {
		const statement = statements[i];
		const call = statement.type === 'ExpressionStatement' ? (statement.expression as Node) : undefined;
		if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' || !(call.callee.name in TEMPO_CALLS)) continue;
		const value = arithmetic(call.arguments[0] as Node | undefined);
		const bpm = value === undefined ? undefined : Math.round(value * must(TEMPO_CALLS[call.callee.name], 'the tempo factor') * 100) / 100;
		return { statement, bpm };
	}
	return undefined;
}

/** A number, or plain arithmetic of numbers (`140/4`). Anything else is not read. */
function arithmetic(node: Node | undefined): number | undefined {
	if (!node) return undefined;
	if (node.type === 'BinaryExpression' && ['+', '-', '*', '/'].includes(node.operator)) {
		const a = arithmetic(node.left);
		const b = arithmetic(node.right);
		if (a === undefined || b === undefined) return undefined;
		return node.operator === '+' ? a + b : node.operator === '-' ? a - b : node.operator === '*' ? a * b : b === 0 ? undefined : a / b;
	}
	if (node.type === 'ParenthesizedExpression') return arithmetic(node.expression);
	return numberOf(node);
}

/**
 * The edit of the BPM box. A number writes `setcpm(<bpm>/4)`, in place of the song's tempo
 * call or as the first statement of the song (after its header comments). No number (a
 * double click) takes the call out, line and all, so the song plays at Strudel's default.
 */
export function tempoEdit(code: string, bpm: number | undefined): { from: number; to: number; insert: string } | undefined {
	let program: Node;
	try {
		program = parseSong(code);
	} catch {
		return undefined;
	}
	const statements = (program.body as Node[]) ?? [];
	const found = findTempo(statements);
	if (bpm === undefined) {
		if (!found) return undefined;
		let { start, end } = found.statement;
		// The whole line when the call is alone on it.
		const lineStart = code.lastIndexOf('\n', start - 1) + 1;
		const lineEnd = code.indexOf('\n', end);
		if (!code.slice(lineStart, start).trim() && !code.slice(end, lineEnd < 0 ? code.length : lineEnd).trim()) {
			start = lineStart;
			end = lineEnd < 0 ? code.length : lineEnd + 1;
		}
		return { from: start, to: end, insert: '' };
	}
	if (!Number.isFinite(bpm) || bpm <= 0) return undefined;
	const call = `setcpm(${Math.round(bpm * 100) / 100}/4)`;
	if (found) {
		const expression = found.statement.expression as Node;
		return { from: expression.start, to: expression.end, insert: call };
	}
	const first = statements[0];
	const at = first ? first.start : code.length;
	return { from: at, to: at, insert: `${call}\n` };
}
