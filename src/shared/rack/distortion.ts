// The Distort device of the Rack, as Live's Saturator: what superdough's `distort` does to a sample, so the card can
// draw its transfer curve (input level across, output level up), and the edit of its type.
//
// The curves are superdough 1.3.0's waveshapers (helpers.mjs, `distortionAlgorithms`), written again so the page can
// draw them: the drive `k` is `e^dist - 1` and the output is `distortvol` held to 0.001..1 (worklets.mjs,
// DistortProcessor). If upstream changes a curve, the picture is wrong, not the sound.
// @credits Strudel (superdough)
//
// To change the behavior, add a case to distortion.test.ts first.
import type { Edits } from '../chains.ts';
import { must } from '../must.ts';
import { argumentRefusal } from './edits.ts';
import { readRack, type Signatures } from './read.ts';
import type { RackCard } from './types.ts';

/** superdough's names, in its order: a number picks by index and wraps. */
export const DISTORT_TYPES = ['scurve', 'soft', 'hard', 'cubic', 'diode', 'asym', 'fold', 'sinefold', 'chebyshev'] as const;
export type DistortType = (typeof DISTORT_TYPES)[number];

export const DISTORT_LABELS: Record<DistortType, string> = {
	scurve: 'S-Curve',
	soft: 'Soft',
	hard: 'Hard',
	cubic: 'Cubic',
	diode: 'Diode',
	asym: 'Asym',
	fold: 'Fold',
	sinefold: 'Sine Fold',
	chebyshev: 'Chebyshev',
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const squash = (x: number) => x / (1 + x);
const mod = (n: number, m: number) => ((n % m) + m) % m;
const soft = (x: number, k: number) => Math.tanh(x * (1 + k));

function fold(x: number, k: number): number {
	const window = mod((1 + 0.5 * k) * x + 1, 4);
	return 1 - Math.abs(window - 2);
}

function diode(x: number, k: number, asym: boolean): number {
	const g = 1 + 2 * k;
	const bias = 0.07 * squash(Math.log1p(k));
	const y = soft(x + bias, 2 * k) - soft(asym ? bias : -x + bias, 2 * k);
	// Divided by the slope at 0, so a quiet sound passes almost as it is.
	const sech = 1 / Math.cosh(g * bias);
	return soft(y / Math.max(1e-8, (asym ? 1 : 2) * g * sech * sech), k);
}

function cubic(x: number, k: number): number {
	const t = squash(Math.log1p(k));
	return soft((x - (t / 3) * x * x * x) / (1 - t / 3), k);
}

function chebyshev(x: number, k: number): number {
	const kl = 10 * Math.log1p(k);
	let previous = 1;
	let current = x;
	let y = x;
	for (let i = 2; i < 64; i++) {
		const next = 2 * x * current - previous;
		previous = current;
		current = next;
		if (i % 2 === 0) y += Math.min((1.3 * kl) / i, 2) * next;
	}
	return soft(y, kl / 20);
}

const SHAPES: Record<DistortType, (x: number, k: number) => number> = {
	scurve: (x, k) => ((1 + k) * x) / (1 + k * Math.abs(x)),
	soft,
	hard: (x, k) => clamp((1 + k) * x, -1, 1),
	cubic,
	diode: (x, k) => diode(x, k, false),
	asym: (x, k) => diode(x, k, true),
	fold,
	sinefold: (x, k) => Math.sin((Math.PI / 2) * fold(x, k)),
	chebyshev,
};

/** The type a written value picks, as superdough reads it: a name, or a number by index that wraps; else the first. */
export function distortType(written: string | number | undefined): DistortType {
	if (typeof written === 'number' && Number.isFinite(written)) return must(DISTORT_TYPES[mod(Math.floor(written), DISTORT_TYPES.length)], 'a distortion type');
	const text = String(written ?? '').trim().replace(/^["'`]|["'`]$/g, '');
	if (/^-?\d+$/.test(text)) return distortType(Number(text));
	return (DISTORT_TYPES as readonly string[]).includes(text) ? (text as DistortType) : 'scurve';
}

/** The output for each input from -1 to 1, `points` of them: what the card draws. */
export function distortCurve(type: DistortType, drive: number, volume: number, points = 65): number[] {
	const k = Math.expm1(Math.max(0, drive));
	const gain = clamp(volume, 0.001, 1);
	return Array.from({ length: points }, (_, i) => gain * SHAPES[type](-1 + (2 * i) / (points - 1), k));
}

export interface DistortSettings {
	drive: number;
	volume: number;
	type: DistortType;
	/** Where the type is written: its own call, the third field of `distort("3:.5:diode")`, or nowhere (the default). */
	typeAt: 'call' | 'string' | 'none';
}

/** What a Distort card plays: its knobs' values, and the type from `.disttype()` or the `"drive:volume:type"` form. */
export function distortSettings(card: RackCard): DistortSettings {
	const param = (name: string) => card.params.find((p) => p.name === name);
	const dist = param('dist');
	const written = /^["'`]\s*([\d.]+)\s*(?::\s*([\d.]+)\s*)?(?::\s*(\w+)\s*)?["'`]$/.exec(dist?.text ?? '');
	const typeCall = param('disttype');
	const drive = dist?.value ?? (written ? Number(written[1]) : (dist?.def ?? 0));
	const volume = param('distvol')?.value ?? (written?.[2] ? Number(written[2]) : 1);
	if (typeCall?.text !== undefined) return { drive, volume, type: distortType(typeCall.text), typeAt: 'call' };
	if (written?.[3]) return { drive, volume, type: distortType(written[3]), typeAt: 'string' };
	return { drive, volume, type: 'scurve', typeAt: 'none' };
}

/** A type picked on the card: `.disttype("diode")` in place of the one written, or after the card's last call. */
export function distortTypeEdits(code: string, chain: number, cardId: string, type: string, signatures: Signatures = []): Edits {
	if (!(DISTORT_TYPES as readonly string[]).includes(type)) return { refused: `${type} is not a distortion type` };
	const card = readRack(code, chain, signatures)?.cards.find((c) => c.id === cardId && c.kind === 'distort');
	if (!card) return { refused: 'The part has no Distort card' };
	if (card.bypassed) return { refused: 'Distort is bypassed' };
	const settings = distortSettings(card);
	if (settings.typeAt === 'string') return { refused: 'The type is written in the distort string: edit it in the code' };
	const param = card.params.find((p) => p.name === 'disttype');
	const argument = param && argumentRefusal(param);
	if (argument) return { refused: argument };
	if (param?.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: `"${type}"` }] };
	const end = card.calls[card.calls.length - 1]?.to;
	if (end === undefined) return { refused: 'Distort has no call to add the type to' };
	return { edits: [{ from: end, to: end, insert: `.disttype("${type}")` }] };
}
