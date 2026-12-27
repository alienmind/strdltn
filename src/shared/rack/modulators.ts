// The modulators of superdough, `.lfo({...})`, `.env({...})` and `.bmod({...})`, as devices: a knob for each key of
// the object, also one the code does not write yet, and the control it moves. As Max for Live's LFO, which is mapped
// to a knob of another device: here the map is `control`, or the control written just before it in the chain.
//
// To change the behavior, add a case to modulators.test.ts first.
import type { AstNode as Node } from '../ast.ts';
import type { MixerModel } from '../chains.ts';
import { paramOf } from './params.ts';
import { LFO_SHAPE_NAMES, text } from './ranges.ts';
import type { SpineItem } from './spine.ts';
import type { ParamSpec, RackCard, RackParam } from './types.ts';

interface Key extends ParamSpec {
	/** The key's other names. */
	aliases: readonly string[];
}

const knob = (label: string, min: number, max: number, def: number, ...aliases: string[]): Key => ({ label, min, max, def, aliases });
const CONTROL = { control: { ...text('Control'), aliases: ['c'] }, subControl: { ...text('Sub'), aliases: ['sc'] } } satisfies Readonly<Record<string, Key>>;
const DEPTH: Readonly<Record<string, Key>> = { depth: knob('Depth', -4, 4, 1, 'dep', 'dr'), depthabs: knob('Depth abs', -5000, 5000, 0, 'da') };
const FXI: Readonly<Record<string, Key>> = { fxi: { ...knob('FX index', 0, 16, 0), step: 1 } };

/** The keys of each modulator, in the order of its knobs (controls.mjs of @strudel/core 1.2.6). */
const KEYS: Readonly<Record<string, Readonly<Record<string, Key>>>> = {
	lfo: {
		...CONTROL,
		rate: knob('Rate', 0, 20, 1, 'r'),
		...DEPTH,
		shape: { ...text('Shape'), options: LFO_SHAPE_NAMES, aliases: ['sh'] },
		skew: knob('Skew', 0, 1, 0.5, 'sk'),
		dcoffset: knob('Offset', -1, 1, -0.5, 'dc'),
		curve: knob('Curve', 0.1, 4, 1, 'cu'),
		sync: knob('Sync', 0, 16, 1, 's'),
		...FXI,
	},
	env: {
		...CONTROL,
		...DEPTH,
		attack: knob('Attack', 0, 2, 0.005, 'att', 'a'),
		decay: knob('Decay', 0, 2, 0.14, 'dec', 'd'),
		sustain: knob('Sustain', 0, 1, 0, 'sus', 's'),
		release: knob('Release', 0, 2, 0.1, 'rel', 'r'),
		acurve: knob('A curve', -1, 1, 0, 'ac'),
		dcurve: knob('D curve', -1, 1, 0, 'dc'),
		rcurve: knob('R curve', -1, 1, 0, 'rc'),
		...FXI,
	},
	bmod: { bus: { ...knob('Bus', 1, 16, 1, 'b'), step: 1 }, ...CONTROL, ...DEPTH, dc: knob('Offset', -1, 1, 0), ...FXI },
};

/** The knobs a modulator shows before the code writes them. */
const SHOWN: Readonly<Record<string, readonly string[]>> = {
	lfo: ['rate', 'depth', 'shape', 'skew'],
	env: ['depth', 'attack', 'decay', 'sustain', 'release'],
	bmod: ['bus', 'depth'],
};

export const MODULATORS: Readonly<Record<string, { title: string; add: string }>> = {
	lfo: { title: 'LFO', add: '.lfo({ rate: 2, depth: .5 })' },
	env: { title: 'Envelope', add: '.env({ depth: 2, attack: .01, decay: .2 })' },
	bmod: { title: 'Bus Mod', add: '.bmod({ bus: 1, depth: 1 })' },
};

export const isModulator = (name: string): boolean => Object.hasOwn(MODULATORS, name);

function propertyOf(object: Node, name: string, key: Key): Node | undefined {
	return (object?.properties as Node[] | undefined)?.find((p) => p.type === 'Property' && [name, ...key.aliases].includes(p.key.name ?? p.key.value));
}

/** Where a key the object lacks is written, and what goes around its value. */
function insertOf(item: SpineItem, object: Node | undefined, name: string): RackParam['insert'] {
	if (!object) return { at: item.end - 1, before: `{ ${name}: `, after: ' }' };
	const last = (object.properties as Node[]).at(-1);
	return last ? { at: last.end + item.shift, before: `, ${name}: ` } : { at: object.start + 1 + item.shift, before: ` ${name}: `, after: ' ' };
}

/** The knobs of a modulator call: the keys the code writes, and those of `SHOWN` it does not. */
export function modulatorParams(code: string, model: MixerModel, item: SpineItem): RackParam[] {
	const object = item.args[0]?.type === 'ObjectExpression' ? item.args[0] : undefined;
	// A config that is not written out (a constant): shown as code, nothing to turn.
	if (item.args[0] && !object) return [paramOf(code, model, 'config', item.name, text('Config'), item.args[0], item.shift)];
	return Object.entries(KEYS[item.name] ?? {}).flatMap(([name, key]) => {
		const { aliases: _names, ...spec } = key;
		const value = propertyOf(object, name, key)?.value;
		if (value) return [paramOf(code, model, name, item.name, spec, value, item.shift)];
		if (item.comment !== undefined || !SHOWN[item.name]?.includes(name)) return [];
		const insert = insertOf(item, object, name);
		return [{ ...paramOf(code, model, name, item.name, spec, undefined, item.shift), ...(insert ? { insert } : {}) }];
	});
}

/** Where the name of the control is written: over the one there, or as a new key. */
export function mapPlace(item: SpineItem): RackCard['mapPlace'] {
	const object = item.args[0]?.type === 'ObjectExpression' ? item.args[0] : undefined;
	if (item.comment !== undefined || (item.args[0] && !object)) return undefined;
	const value = propertyOf(object, 'control', CONTROL.control)?.value;
	if (value) return { from: value.start + item.shift, to: value.end + item.shift, before: '', after: '' };
	const insert = insertOf(item, object, 'control');
	return insert && { from: insert.at, to: insert.at, before: insert.before, after: insert.after ?? '' };
}

/** The control a modulator moves: the one it names, else the call before it that is not a modulator itself. */
export function modulatorTarget(params: readonly RackParam[], before: readonly SpineItem[]): string | undefined {
	const named = params.find((p) => p.name === 'control')?.text?.replace(/["'`]/g, '').trim();
	const sub = params.find((p) => p.name === 'subControl')?.text?.replace(/["'`]/g, '').trim();
	const target = named || before.filter((item) => !isModulator(item.name)).at(-1)?.name;
	return target && (sub ? `${target} ${sub}` : target);
}

/** A key's number as the card shows it, for the picture. */
export function keyValue(card: Pick<RackCard, 'params'>, name: string): number {
	const param = card.params.find((p) => p.name === name);
	return param?.value ?? param?.def ?? 0;
}
