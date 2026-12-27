// The dynamics cards of the Rack as pictures: the Compressor's transfer curve (input level across, output level up, in
// dB) and the Duck's pump (the gain of the orbits it ducks over a cycle).
//
// What plays is superdough 1.3.0's: the compressor is a Web Audio DynamicsCompressorNode with superdough's defaults
// for what the code does not write (helpers.mjs `getCompressor`: threshold -3, ratio 10, knee 10), and the duck ramps
// the ducked orbit's gain down to `1 - sqrt(depth)` over the onset, then back to 1 over the attack
// (superdoughoutput.mjs `duck`), written again here to draw them.
// @credits Strudel (superdough)
//
// The curve is the textbook soft knee: the browser's compressor has its own knee curve and adds a makeup gain, so the
// picture is the shape of the setting, not a measurement.
//
// To change the behavior, add a case to dynamics.test.ts first.
import { must } from '../must.ts';
import { playedValue } from './played.ts';
import type { RackCard } from './types.ts';

export interface CompressorSettings {
	threshold: number;
	ratio: number;
	knee: number;
}

const COMPRESSOR_DEFAULTS: CompressorSettings = { threshold: -3, ratio: 10, knee: 10 };

/** What a Compressor card plays: its knobs, or the `"threshold:ratio:knee:attack:release"` string, else superdough's defaults. */
export function compressorSettings(card: RackCard): CompressorSettings {
	const written = /^["'`]([^"'`]*)["'`]$/.exec(card.params.find((p) => p.name === 'compressor')?.text?.trim() ?? '')?.[1];
	const fields = written !== undefined ? written.split(':').map((f) => (f.trim() === '' ? undefined : Number(f))) : [];
	const pick = (name: string, field: number, fallback: number) => {
		const value = playedValue(card, name) ?? fields[field];
		return value !== undefined && Number.isFinite(value) ? value : fallback;
	};
	return {
		threshold: pick('compressor', 0, COMPRESSOR_DEFAULTS.threshold),
		ratio: Math.max(1, pick('compressorRatio', 1, COMPRESSOR_DEFAULTS.ratio)),
		knee: Math.max(0, pick('compressorKnee', 2, COMPRESSOR_DEFAULTS.knee)),
	};
}

/** The output level in dB for an input level in dB, with a soft knee `knee` dB wide around the threshold. */
export function compressedDb(input: number, { threshold, ratio, knee }: CompressorSettings): number {
	const over = input - threshold;
	if (knee > 0 && Math.abs(over) <= knee / 2) return input + ((1 / ratio - 1) * (over + knee / 2) ** 2) / (2 * knee);
	return over <= 0 ? input : threshold + over / ratio;
}

/** The output for each input from `lo` to `hi` dB, `points` of them. */
export function compressorCurve(settings: CompressorSettings, points = 61, lo = -60, hi = 0): number[] {
	return Array.from({ length: points }, (_, i) => compressedDb(lo + ((hi - lo) * i) / (points - 1), settings));
}

export interface DuckSettings {
	depth: number;
	/** Seconds from the hit to the deepest point. */
	onset: number;
	/** Seconds from the deepest point back to full level. */
	attack: number;
}

/** What a Duck card plays: its knobs, else superdough's defaults (depth 1, onset 0, attack 0.1 s). */
export function duckSettings(card: RackCard): DuckSettings {
	return {
		depth: Math.min(1, Math.max(0, playedValue(card, 'duckdepth') ?? 1)),
		onset: Math.max(0, playedValue(card, 'duckonset') ?? 0),
		attack: Math.max(0.002, playedValue(card, 'duckattack') ?? 0.1),
	};
}

/** The level of a ducked orbit `dt` seconds after a hit. */
function duckedAt(dt: number, { depth, onset, attack }: DuckSettings): number {
	const floor = Math.min(1, Math.max(0.01, 1 - Math.sqrt(depth)));
	if (dt < onset) return floor ** (dt / onset);
	if (dt < onset + attack) return floor ** (1 - (dt - onset) / attack);
	return 1;
}

/**
 * The gain of the ducked orbits across one cycle of `seconds`, `points` of them, for hits at `hits` (0 to 1 of the
 * cycle). A hit of the cycle before still pulls at the start of this one.
 */
export function duckCurve(settings: DuckSettings, hits: readonly number[], seconds: number, points = 97): number[] {
	const sorted = [...hits].sort((a, b) => a - b);
	return Array.from({ length: points }, (_, i) => {
		const at = i / (points - 1);
		if (!sorted.length) return 1;
		const last = [...sorted].reverse().find((h) => h <= at) ?? must(sorted[sorted.length - 1], 'the last hit') - 1;
		return duckedAt((at - last) * seconds, settings);
	});
}

/**
 * The steps of a cycle where the part hits, from its Sequence (the strongest row at each step): what the Duck's pump
 * is drawn over. A part without a Sequence (a melody, a part built by code) is drawn as a hit on each of 4 beats.
 */
export function hitSteps(sequence: { steps: number; rows: readonly { hits: readonly number[] }[] } | undefined): { cells: number[]; hits: number[] } {
	const steps = sequence?.steps ?? 0;
	if (!sequence || steps < 1 || !sequence.rows.length) return { cells: [1, 1, 1, 1], hits: [0, 0.25, 0.5, 0.75] };
	const cells = Array.from({ length: steps }, (_, i) => Math.max(0, ...sequence.rows.map((row) => row.hits[i] ?? 0)));
	return { cells, hits: cells.flatMap((v, i) => (v > 0 ? [i / steps] : [])) };
}
