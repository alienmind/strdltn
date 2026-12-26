// FM with up to eight operators, as superdough 1.3.0 wires them (helpers.mjs, `applyFM`): `fmi3` sends operator 3 into
// operator 2, `fmi2` operator 2 into 1, `fmi` operator 1 into the pitch of the sound; `fmi31` sends 3 into 1 beside
// that, and `fmi22` feeds 2 back into itself. The names of all those controls, their knobs, and the wiring of a part
// as its FM Operators card draws it.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to operators.test.ts first.
import type { ParamSpec } from './types.ts';

const OPERATORS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
/** The controls of an operator, in the order of its knobs: the control of operator 1 (on the FM card), and its short name. */
const CONTROLS: readonly (readonly [name: string, short: string])[] = [['fmi', 'fm'], ['fmh', ''], ['fmwave', ''], ['fmenv', ''], ['fmattack', 'fmatt'], ['fmdecay', 'fmdec'], ['fmsustain', 'fmsus'], ['fmrelease', 'fmrel']];
const later = OPERATORS.slice(1);
/** The pairs of the matrix, `[from, to]`, 0 the sound itself. */
const PAIRS = [0, ...OPERATORS].flatMap((from) => [0, ...OPERATORS].map((to) => [from, to] as const));

/** The calls of the FM Operators card: operators 2 to 8, then the matrix. */
export const OPERATOR_CALLS: readonly string[] = [...later.flatMap((n) => CONTROLS.map(([name]) => `${name}${n}`)), ...PAIRS.map(([from, to]) => `fmi${from}${to}`)];

/** Their short names. */
export const OPERATOR_ALIASES: Readonly<Record<string, string>> = Object.fromEntries([
	...later.flatMap((n) => CONTROLS.flatMap(([name, short]) => (short ? [[`${short}${n}`, `${name}${n}`]] : []))),
	...PAIRS.map(([from, to]) => [`fm${from}${to}`, `fmi${from}${to}`]),
]);

/** Operator 1 with its number: the same controls as without it, on the FM card. */
export const FIRST_ALIASES: Readonly<Record<string, string>> = Object.fromEntries(CONTROLS.flatMap(([name, short]) => [[`${name}1`, name], ...(short ? [[`${short}1`, name]] : [])]));

/** The knobs of all of them, from the ones the FM card has for operator 1. */
export function operatorKnobs(first: Readonly<Record<string, readonly ParamSpec[]>>): Record<string, readonly ParamSpec[]> {
	const of = (name: string, label: (known: string) => string): readonly ParamSpec[] => (first[name] ?? []).map((spec) => ({ ...spec, label: label(spec.label) }));
	return Object.fromEntries([
		...later.flatMap((n) => CONTROLS.map(([name]) => [`${name}${n}`, of(name, (label) => `${n} ${label}`)])),
		...PAIRS.map(([from, to]) => [`fmi${from}${to}`, of('fmi', () => `${from || 'out'} > ${to || 'out'}`)]),
	]) as Record<string, readonly ParamSpec[]>;
}

export interface Wire {
	/** 1 to 8, or 0 for the sound. */
	from: number;
	to: number;
	index: number;
}

/** The wires that the controls written make, with operator 1 into the sound first when `first` (its index) is not 0. */
export function wiresOf(written: Iterable<readonly [name: string, index: number]>, first: number): Wire[] {
	const wires: Wire[] = first ? [{ from: 1, to: 0, index: first }] : [];
	for (const [name, index] of written) {
		const [, from, to] = /^fmi(\d)(\d)?$/.exec(name) ?? [];
		if (from !== undefined && index) wires.push({ from: Number(from), to: to === undefined ? Number(from) - 1 : Number(to), index });
	}
	return wires;
}

/**
 * How many wires each operator is away from the sound, which is the column it is drawn in; an operator that never
 * reaches the sound (it is not heard) is a column past the last.
 */
export function depthsOf(wires: readonly Wire[]): Map<number, number> {
	const depths = new Map<number, number>([[0, 0]]);
	for (let depth = 1; depth <= OPERATORS.length; depth++) for (const wire of wires) if (depths.get(wire.to) === depth - 1 && !depths.has(wire.from)) depths.set(wire.from, depth);
	const last = Math.max(...depths.values());
	for (const { from, to } of wires) for (const node of [from, to]) if (!depths.has(node)) depths.set(node, last + 1);
	return depths;
}
