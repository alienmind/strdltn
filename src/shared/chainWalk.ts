// Helpers over acorn's tree of a song, for the Mixer's model (chains.ts) and the readers of its sliders.
import type { AstNode as Node } from './ast.ts';

export function numberOf(node: Node | undefined): number | undefined {
	if (node?.type === 'Literal' && typeof node.value === 'number') return node.value;
	if (node?.type === 'UnaryExpression' && node.operator === '-' && node.argument.type === 'Literal' && typeof node.argument.value === 'number') return -node.argument.value;
	return undefined;
}

export function isSliderCall(node: Node): boolean {
	return node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'slider' && node.arguments.length > 0;
}

/** An identifier that reads a variable, not the name of a property or a declaration. */
export function isReference(node: Node, parent: Node | undefined): boolean {
	if (!parent) return true;
	if (parent.type === 'MemberExpression' && parent.property === node && !parent.computed) return false;
	if (parent.type === 'Property' && parent.key === node && !parent.computed && parent.value !== node) return false;
	if (parent.type === 'VariableDeclarator' && parent.id === node) return false;
	return true;
}

/**
 * The call whose arguments hold `node`, going up through anything that is not a call:
 * `.gain(KICK_VOL)` and `.gain(KICK_VOL.mul(2))` give "gain", `.lpf(sine.range(200,
 * slider(...)))` gives "range", as the stage's rule does. Arithmetic is not the call a
 * slider feeds: `.lpf(curve.mul(OPEN))` gives "lpf", where a song scales a curve of its
 * arrangement with a slider (the template's demo.strudel).
 */
const ARITHMETIC = new Set(['mul', 'add', 'sub', 'div', 'mod']);

export function feedingCall(node: Node, parents: Node[]): string | undefined {
	let child = node;
	for (let i = parents.length - 1; i >= 0; i--) {
		const parent = parents[i];
		if (parent.type === 'CallExpression' && (parent.arguments as Node[]).includes(child)) {
			const callee = parent.callee;
			if (callee.type === 'MemberExpression' && !callee.computed && ARITHMETIC.has(callee.property.name)) {
				child = parent;
				continue;
			}
			if (callee.type === 'MemberExpression' && !callee.computed) return callee.property.name;
			if (callee.type === 'Identifier') return callee.name;
			return undefined;
		}
		if (/Statement|Declaration|Function/.test(parent.type)) return undefined;
		child = parent;
	}
	return undefined;
}

/** Calls `visit` for every node in the order of the code, with the nodes above it. */
export function walk(node: Node, parents: Node[], visit: (node: Node, parents: Node[]) => void): void {
	visit(node, parents);
	parents.push(node);
	for (const key in node) {
		if (key === 'type' || key === 'start' || key === 'end') continue;
		const value = node[key];
		if (Array.isArray(value)) {
			for (const child of value) if (child && typeof child.type === 'string') walk(child, parents, visit);
		} else if (value && typeof value.type === 'string') {
			walk(value, parents, visit);
		}
	}
	parents.pop();
}

/** The line that holds `offset`, 1-based, and its code without the indent. */
export function lineOf(code: string, offset: number): { line: number; code: string } {
	const start = code.lastIndexOf('\n', offset - 1) + 1;
	const end = code.indexOf('\n', offset);
	return { line: code.slice(0, start).split('\n').length, code: code.slice(start, end < 0 ? undefined : end).trim() };
}
