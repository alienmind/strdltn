// "Insert slider" on a knob of the Devices view (UX-6): the edits that put a firmware parameter on a slider of the
// part that plays the firmware. Apart from deviceParams.ts, which the Devices page loads, because this one parses the
// song (acorn) and only the host needs it.
import { chainStatements, expressionOf, readChains } from './chains.ts';
import type { DeviceParam } from './devices.ts';
import { vpSliderCall } from './deviceParams.ts';

/** A constant's name for a part's parameter: `PAD_A_CUTOFF`, with `_2` and on when the code has it already. */
export function vpConstName(code: string, part: string, id: string): string {
	const clean = (text: string) => text.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase();
	let base = [clean(part), clean(id)].filter(Boolean).join('_') || 'PARAM';
	if (/^\d/.test(base)) base = `P_${base}`;
	const taken = (name: string) => new RegExp(`\\b${name}\\b`).test(code);
	if (!taken(base)) return base;
	for (let n = 2; ; n++) if (!taken(`${base}_${n}`)) return `${base}_${n}`;
}

/**
 * "Insert slider" on a Devices knob: `const <NAME> = slider(...)` above part `chain` (above the comments that belong to
 * it, so `// @color` stays on the part), and `.vp("<id>", <NAME>)` on the part, or the value of the part's own
 * `.vp("<id>", ...)` replaced by `<NAME>`. One edit list, so it is one undo step. Undefined when the part is not there.
 */
export function vpSliderEdits(
	code: string,
	chain: number,
	param: Pick<DeviceParam, 'id' | 'min' | 'max' | 'steps'>,
	value: number,
): { edits: { from: number; to: number; insert: string }[]; name: string } | undefined {
	const model = readChains(code);
	if ('error' in model) return undefined;
	const target = model.chains[chain];
	const statement = target && chainStatements(code)[chain];
	if (!statement) return undefined;
	const expression = expressionOf(statement);
	const name = vpConstName(code, target.name, param.id);
	let lineStart = code.lastIndexOf('\n', statement.start - 1) + 1;
	while (lineStart > 0) {
		const above = code.lastIndexOf('\n', lineStart - 2) + 1;
		if (!code.slice(above, lineStart - 1).trim().startsWith('//')) break;
		lineStart = above;
	}
	const declare = { from: lineStart, to: lineStart, insert: `const ${name} = ${vpSliderCall(param, value)}\n` };
	// The part's own .vp for this id, when it has one: its value becomes the slider, rather than a second .vp after it.
	for (let node = expression; node?.type === 'CallExpression' && node.callee.type === 'MemberExpression'; node = node.callee.object) {
		const first = node.arguments?.[0];
		const second = node.arguments?.[1];
		if (node.callee.property?.name === 'vp' && first?.type === 'Literal' && String(first.value).toLowerCase() === param.id.toLowerCase() && second) {
			return { edits: [declare, { from: second.start, to: second.end, insert: name }], name };
		}
	}
	return { edits: [declare, { from: expression.end, to: expression.end, insert: `.vp("${param.id}", ${name})` }], name };
}

/**
 * The part that plays a firmware copy: the one that names the firmware (`vibefm1:<id>`) on the copy's orbit, else any
 * part that names it, else the part on that orbit. The index in `chains`, or -1.
 */
export function deviceChain(text: string, chains: readonly { from: number; to: number; orbit?: number }[], device: { id: string; orbit: number }): number {
	const needle = device.id.toLowerCase();
	const names = (c: { from: number; to: number }) => text.slice(c.from, c.to).toLowerCase().includes(needle);
	let index = chains.findIndex((c) => (c.orbit ?? 1) === device.orbit && names(c));
	if (index < 0) index = chains.findIndex(names);
	if (index < 0) index = chains.findIndex((c) => (c.orbit ?? 1) === device.orbit);
	return index;
}
