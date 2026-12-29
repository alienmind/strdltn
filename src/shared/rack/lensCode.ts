// The code the engine runs to say what each call of a part did: the part's chain taken apart, so the pattern before
// and after every call can be asked for its notes. `s("bd*4").fast(2).rev()` becomes three patterns, `p0` to `p2`, and
// the picture of `fast` is p0 against p1. It runs beside the song (src/webview/lens.ts), never in it, and only for a
// text the engine has evaluated.
//
// What would act on the page or the outside is left out: a visual (`._scope()`, `.pianoroll()`), an output (`.midi()`,
// `.osc()`), a log. A `slider(...)` is its number, so the song's sliders keep their places.
//
// To change the behavior, add a case to lensCode.test.ts first.
import { type AstNode as Node, parseSong } from '../ast.ts';
import { chainStatements, expressionOf, isReference, isSliderCall, walk } from '../chains.ts';
import { follow, followedText } from '../follow.ts';
import type { Rack } from './types.ts';
import { spineOf } from './spine.ts';

/** Calls that draw, send or print: a chain without them plays the same notes. */
const OUTSIDE = /^(_.*|scope|tscope|fscope|spectrum|spiral|pitchwheel|pianoroll|punchcard|wordfall|markcss|drawLine|midi|osc|csound|csoundm|serial|mqtt|log|logValues|onTrigger|onTriggerTime|p|p1|p2|p3|d1|d2|d3|d4|draw|animate|hydra|K|worklet)$/;

/** The calls whose picture needs their own pattern, and which argument it is: as a method, and as the start of the chain. */
const CONTROLLED: Readonly<Record<string, { method: number; root?: number }>> = { restart: { method: 0 }, reset: { method: 0 }, mask: { method: 0 }, xfade: { method: 0, root: 1 } };

export interface LensStep {
	/** The pattern after this call; the one before it is `index - 1`. 0 is what the chain starts from. */
	index: number;
	/** The card of the Rack the call has. */
	card: string;
}

export interface LensPlan {
	/** The program: its value is `{ patterns, errors, controls }`, by index. */
	code: string;
	steps: LensStep[];
}

interface Cut {
	from: number;
	to: number;
	insert: string;
}

/** What to change in `node` so that it runs beside the song: sliders to their numbers, visuals and outputs left out. */
function cutsOf(code: string, node: Node): Cut[] {
	const cuts: Cut[] = [];
	walk(node, [], (child, parents) => {
		if (isSliderCall(child)) {
			const parent = parents.at(-1);
			const call = parents.at(-2);
			// `slider(...).knob(5)` is the slider with its MIDI knob.
			const whole = parent?.type === 'MemberExpression' && parent.property.name === 'knob' && call?.type === 'CallExpression' ? call : child;
			const value = child.arguments[0];
			cuts.push({ from: whole.start, to: whole.end, insert: `(${code.slice(value.start, value.end)})` });
		} else if (child.type === 'CallExpression' && child.callee.type === 'MemberExpression' && !child.callee.computed && OUTSIDE.test(child.callee.property.name)) {
			cuts.push({ from: child.callee.object.end, to: child.end, insert: '' });
		}
	});
	return cuts;
}

/** `code` from `from` to `to` with the cuts that lie in it; a cut inside another one is gone with it. */
function sliceWith(code: string, from: number, to: number, cuts: readonly Cut[]): string {
	let out = '';
	let at = from;
	for (const cut of [...cuts].sort((a, b) => a.from - b.from || b.to - a.to)) {
		if (cut.from < at || cut.to > to) continue;
		out += code.slice(at, cut.from) + cut.insert;
		at = cut.to;
	}
	return out + code.slice(at, to);
}

/** The names `node` reads. */
function namesIn(node: Node): Set<string> {
	const names = new Set<string>();
	walk(node, [], (child, parents) => {
		if (child.type === 'Identifier' && isReference(child, parents.at(-1))) names.add(child.name);
	});
	return names;
}

/** The names a top-level statement declares; none for any other statement. */
function declaredBy(statement: Node): string[] {
	if (statement.type === 'FunctionDeclaration') return [statement.id.name];
	if (statement.type !== 'VariableDeclaration') return [];
	return (statement.declarations as Node[]).flatMap(({ id }) => (id.type === 'Identifier' ? [id.name as string] : [...namesIn(id)]));
}

/** The song's declarations that `nodes` read, and those they read in turn, in the order of the code. */
function declarationsFor(program: Node, nodes: readonly Node[]): Node[] {
	const wanted = new Set<Node>();
	const queue = [...nodes];
	for (let node = queue.pop(); node; node = queue.pop()) {
		const names = namesIn(node);
		for (const statement of program.body as Node[]) {
			if (wanted.has(statement) || !declaredBy(statement).some((name) => names.has(name))) continue;
			wanted.add(statement);
			queue.push(statement);
		}
	}
	return (program.body as Node[]).filter((statement) => wanted.has(statement));
}

/**
 * The song with the helpers of part `chain` written out in it, so each of its calls can be run alone, and where the
 * calls start in the song as it is: what the Rack's cards know them by. Throws on code that does not parse.
 */
function writtenOut(song: string, chain: number): { code: string; dots: number[] } {
	const statement = chainStatements(song)[chain];
	if (!statement) return { code: song, dots: [] };
	const expression = expressionOf(statement);
	const followed = follow(parseSong(song), expression);
	const dots = spineOf(song, followed).items.map((item) => item.dot);
	return { code: followed === expression ? song : song.slice(0, expression.start) + followedText(song, followed) + song.slice(expression.end), dots };
}

/**
 * The program for the cards of `rack` that have a face, or undefined when none has or the part cannot be run apart
 * from its song.
 */
export function lensPlan(song: string, rack: Rack): LensPlan | undefined {
	const faced = rack.cards.filter((card) => card.face && !card.bypassed);
	if (!faced.length) return undefined;
	let program: Node;
	let code: string;
	let dots: number[];
	try {
		({ code, dots } = writtenOut(song, rack.chain));
		program = parseSong(code);
	} catch {
		// Half typed code: the Rack shows its last cards, and there is nothing to run.
		return undefined;
	}
	const statement = chainStatements(code)[rack.chain];
	if (!statement) return undefined;
	const { root, items } = spineOf(code, expressionOf(statement));
	const steps = faced.flatMap((card) => {
		const index = card.id === 'source' ? 0 : dots.indexOf(card.calls[0]?.from ?? -1) + 1;
		return index > 0 || card.id === 'source' ? [{ index, card: card.id }] : [];
	});
	if (!steps.length) return undefined;
	const last = Math.max(...steps.map((s) => s.index));
	const used = items.slice(0, last);
	const cuts = cutsOf(code, statement);
	const lines = declarationsFor(program, [root, ...used.flatMap((item) => item.args)]).map((node) => sliceWith(code, node.start, node.end, cutsOf(code, node)));
	lines.push('const patterns__ = [];', 'const errors__ = {};', 'const controls__ = {};', `let p__ = ${sliceWith(code, root.start, root.end, cuts)};`, 'patterns__.push(p__);');
	const control = (index: number, arg: Node | undefined) => {
		// A control that does not run leaves the picture without it.
		if (arg) lines.push(`try { controls__[${index}] = (${sliceWith(code, arg.start, arg.end, cuts)}); } catch { /* no control */ }`);
	};
	const rootControl = root.type === 'CallExpression' && root.callee.type === 'Identifier' ? CONTROLLED[root.callee.name as string]?.root : undefined;
	if (rootControl !== undefined) control(0, root.arguments[rootControl]);
	used.forEach((item, i) => {
		const place = Object.hasOwn(CONTROLLED, item.name) ? CONTROLLED[item.name] : undefined;
		if (place) control(i + 1, item.args[place.method]);
		if (!OUTSIDE.test(item.name)) lines.push(`try { p__ = (p__)${sliceWith(code, item.dot, item.end, cuts)}; } catch (error) { errors__[${i + 1}] = String(error?.message ?? error); }`);
		lines.push('patterns__.push(p__);');
	});
	lines.push('({ patterns: patterns__, errors: errors__, controls: controls__ })');
	return { code: `${lines.join('\n')}\n`, steps };
}
