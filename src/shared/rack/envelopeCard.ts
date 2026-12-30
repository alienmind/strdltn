// The envelope a Rack card plays, for its picture: the Amp Envelope's `attack`..`release`, or a filter band's
// `lpattack`..`lprelease` (prefix `lp`), read from the card's knobs with superdough's defaults; and the knob changes a
// corner dragged on the picture writes.
//
// To change the behavior, add a case to envelopeCard.test.ts first.
import { type Adsr, adsrOf, dragCorner, type EnvelopeScale, FILTER_ADSR, fittedScale, SAMPLE_ADSR, SYNTH_ADSR, type WrittenAdsr } from '../envelope.ts';
import { argSpec } from './ranges.ts';
import type { RackCard, RackChange, RackParam } from './types.ts';

const STAGES = ['attack', 'decay', 'sustain', 'release'] as const;
type Stage = (typeof STAGES)[number];

/**
 * superdough 1.3.0's own sounds (synth.mjs `waveforms` and the sounds it registers, helpers.mjs `noises`): they play
 * the synth envelope by default; everything else is a sample, which plays at full level until it ends.
 * @credits Strudel (superdough)
 */
const SYNTHS = new Set(['triangle', 'square', 'sawtooth', 'sine', 'user', 'one', 'supersaw', 'bytebeat', 'pulse', 'pink', 'white', 'brown', 'crackle']);

/** The defaults of a part by its sound as written (`"sawtooth"`, `"bd:3"`); no sound is superdough's triangle. */
export function defaultEnvelope(sound: string | undefined): Adsr {
	if (sound === undefined) return SYNTH_ADSR;
	const name = sound.replace(/^["'`]|["'`]$/g, '').split(/[:\s]/)[0] ?? '';
	return SYNTHS.has(name) ? SYNTH_ADSR : SAMPLE_ADSR;
}

/** The sound of a part as its cards write it: the `s` or `sound` card, or a chain that starts with `s(...)`. */
export function soundOf(cards: readonly RackCard[]): string | undefined {
	for (const card of cards) {
		const param = card.params.find((p) => p.name === 's' || p.name === 'sound');
		if (!param?.text) continue;
		if (card.kind === 's' || card.kind === 'sound') return param.text;
		// The root card holds the whole call, `s("bd sd")`.
		const root = card.kind === 'source' ? /^(?:s|sound)\(([\s\S]*)\)$/.exec(param.text.trim())?.[1] : undefined;
		if (root !== undefined) return root.trim();
	}
	return undefined;
}

export interface CardEnvelope {
	adsr: Adsr;
	/** A stage's full slot in the picture. */
	scale: EnvelopeScale;
	/** The longest time of each stage's knob. */
	most: EnvelopeScale;
	/** The stages a corner may write: a knob on a pattern or a signal, or a bypassed card, is not the hand's. */
	free: Record<Stage, boolean>;
}

const paramOf = (card: RackCard, prefix: string, stage: Stage): RackParam | undefined => card.params.find((p) => p.name === `${prefix}${stage}`);

/** The prefix of a filter band's envelope calls, by the kind of its card. */
export const BAND_PREFIX: Readonly<Record<string, string>> = { lpf: 'lp', hpf: 'hp', bpf: 'bp' };

/**
 * A filter band with every stage of its envelope among its params. A stage the code does not write has no knob on the
 * card, but its corner is in the picture, so it is added here as a missing one, which a drag writes as a new call.
 */
export function withStages(card: RackCard): RackCard {
	const prefix = BAND_PREFIX[card.kind];
	if (!prefix) return card;
	const absent = STAGES.filter((stage) => !paramOf(card, prefix, stage));
	const params = absent.map((stage): RackParam => {
		const name = `${prefix}${stage}`;
		const { label, min, max, def, log, step, unit } = argSpec(name, 0, undefined, 0);
		return { name, label, min, max, def, log, step, unit, kind: 'missing' };
	});
	return { ...card, params: [...card.params, ...params] };
}

/** The calls that set more than one stage, with what upstream gives a field left out. */
const LINES: Readonly<Record<string, readonly [stages: readonly Stage[], missing?: (first: number) => number]>> = {
	adsr: [STAGES],
	ad: [['attack', 'decay'], (attack) => attack],
	ds: [['decay', 'sustain'], () => 0],
	ar: [['attack', 'release'], (attack) => attack],
};

/** What `.adsr(".1:.2:.5:.3")`, `.ad(".1:.2")`, `.ds(...)` and `.ar(...)` say, a stage a field; nothing for a pattern of them. */
function lineOf(card: RackCard): WrittenAdsr {
	const written: WrittenAdsr = {};
	for (const { name, text } of card.params) {
		const [stages, missing] = LINES[name] ?? [];
		const fields = /^\s*(["'`]?)([\d.\s:]+)\1\s*$/.exec(text ?? '')?.[2]?.split(':').map(Number);
		if (!stages || !fields) continue;
		stages.forEach((stage, i) => {
			const value = fields[i] ?? missing?.(fields[0] ?? 0);
			if (Number.isFinite(value)) written[stage] = value;
		});
	}
	return written;
}

/** The envelope `card` plays: the knobs written, the rest as superdough fills them in from `defaults`. */
export function cardEnvelope(card: RackCard, defaults: Adsr, prefix = ''): CardEnvelope {
	const written: WrittenAdsr = prefix ? {} : lineOf(card);
	const free = {} as Record<Stage, boolean>;
	for (const stage of STAGES) {
		const param = paramOf(card, prefix, stage);
		if (param && param.kind !== 'missing' && param.value !== undefined) written[stage] = param.value;
		free[stage] = !card.bypassed && (param === undefined || param.kind === 'literal' || param.kind === 'slider' || param.kind === 'missing');
	}
	const max = (stage: Stage, fallback: number) => paramOf(card, prefix, stage)?.max || fallback;
	const adsr = adsrOf(written, defaults);
	const most = { attack: max('attack', 2), decay: max('decay', 2), release: max('release', 4) };
	return { adsr, scale: fittedScale(adsr, most), most, free };
}

const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * The stages a filter envelope needs written next to `moved` to stay as the picture shows it. With one stage written
 * superdough no longer uses its defaults for the others (`adsrOf`): `.lpattack(.2)` alone takes the decay away.
 */
function heldStages(card: RackCard, adsr: Adsr, moved: Partial<Adsr>, prefix: string): Partial<Adsr> {
	const written: WrittenAdsr = { ...moved };
	for (const stage of STAGES) {
		const param = paramOf(card, prefix, stage);
		if (param && param.kind !== 'missing') written[stage] ??= param.value ?? adsr[stage];
	}
	const target = { ...adsr, ...moved };
	const held: Partial<Adsr> = {};
	for (const stage of STAGES) {
		if (written[stage] !== undefined || Math.abs(adsrOf(written, FILTER_ADSR)[stage] - target[stage]) < 0.005) continue;
		held[stage] = written[stage] = target[stage];
	}
	return held;
}

/**
 * The knob changes of `corner` dragged to (x, level) on the picture: one per stage it moves that the hand may write,
 * named as the card's knobs. A stage the code does not write yet is written as a knob turned would.
 */
export function envelopeChanges(card: RackCard, envelope: CardEnvelope, corner: number, x: number, level: number, prefix = ''): RackChange[] {
	const dragged = dragCorner(envelope.adsr, envelope.scale, corner, x, level, envelope.most);
	const moved: Partial<Adsr> = prefix && Object.keys(dragged).length ? { ...heldStages(card, envelope.adsr, dragged, prefix), ...dragged } : dragged;
	return STAGES.filter((stage) => moved[stage] !== undefined && envelope.free[stage] && paramOf(card, prefix, stage)).map((stage) => ({
		card: card.id,
		param: `${prefix}${stage}`,
		value: round(moved[stage]!),
	}));
}
