// The Sampler card (components/begin.ts): where its handles stand, and which sample file the part plays, so the page
// can draw that file's waveform. A part whose sound is not one sample file (a synth, a pattern of sounds, a sound the
// list does not have) gets the reason instead, which the card says.
import type { CatalogItem } from '../catalog.ts';
import type { WaveMark, WaveMarks } from '../waveform.ts';
import type { Rack, RackCard, RackParam } from './types.ts';

/** The sample file a part plays, or why there is none to draw. */
export type SampleRef = { sound: string; url: string } | { sound?: string; reason: string };

/** The Sampler's marks as the code says them, which of them the hand may move, and whether the sample loops. */
export interface SamplerMarks {
	marks: WaveMarks;
	/** Marks the code writes as a pattern or a signal: their handles do not move. */
	locked: WaveMark[];
	loop: boolean;
	/** A speed below 0: superdough turns the sample around first, and begin and end count on the turned one. */
	backwards: boolean;
}

const MARKS: readonly WaveMark[] = ['begin', 'end', 'loopBegin', 'loopEnd'];

const valueOf = (param: RackParam | undefined): number | undefined => (param && param.kind !== 'modulated' && param.kind !== 'text' ? (param.value ?? param.def) : undefined);

export function samplerMarks(card: RackCard): SamplerMarks {
	const param = (name: string) => card.params.find((p) => p.name === name);
	const loopOn = (valueOf(param('loop')) ?? 0) >= 1 || param('loop')?.kind === 'modulated';
	const marks: WaveMarks = { begin: valueOf(param('begin')) ?? 0, end: valueOf(param('end')) ?? 1 };
	const loopBegin = valueOf(param('loopBegin'));
	const loopEnd = valueOf(param('loopEnd'));
	// superdough loops from loopBegin (0) to loopEnd (1) when `loop` is on.
	if (loopOn || loopBegin !== undefined) marks.loopBegin = loopBegin ?? 0;
	if (loopOn || loopEnd !== undefined) marks.loopEnd = loopEnd ?? 1;
	const locked = MARKS.filter((name) => param(name)?.kind === 'modulated');
	return { marks, locked, loop: loopOn, backwards: (valueOf(param('speed')) ?? 1) < 0 };
}

/** `"bd:3"` or `'bd'`: the sound and its number, when the string is one sound and not a pattern of them. */
export function oneSound(text: string): { name: string; n?: number } | undefined {
	const inner = /^\s*(["'`])(.*)\1\s*$/s.exec(text)?.[2]?.trim();
	const match = inner !== undefined ? /^([A-Za-z0-9_.-]+)(?::(\d+))?$/.exec(inner) : undefined;
	if (!match?.[1]) return undefined;
	return { name: match[1], ...(match[2] !== undefined ? { n: Number(match[2]) } : {}) };
}

/** The argument of the part's `s` or `sound`: a Source card, or the root `s("...")` the spine hangs on. */
function soundText(rack: Rack): string | undefined {
	const card = rack.cards.find((c) => !c.bypassed && (c.kind === 's' || c.kind === 'sound'));
	if (card) return card.params[0]?.text;
	const root = rack.cards.find((c) => c.id === 'source')?.params[0];
	if (root?.name !== 's' && root?.name !== 'sound') return undefined;
	return /^\w+\(([\s\S]*)\)$/.exec(root.text ?? '')?.[1];
}

const sourceValue = (rack: Rack, kind: string) => rack.cards.find((c) => !c.bypassed && c.kind === kind)?.params[0];

/**
 * The sample file the part plays, for a part with a Sampler card: its `s` as one sound, the bank before it
 * (`RolandTR909_bd`, matched in any case as Strudel does) and its number (`bd:3` or `.n(3)`, wrapping as superdough's
 * getSoundIndex does). A part without a Sampler card gets the file for the picture of its sound, and no reason: that
 * card draws something else then.
 */
export function sampleOfPart(rack: Rack, items: readonly CatalogItem[]): SampleRef | undefined {
	const ref = fileOfPart(rack, items);
	return 'url' in ref || rack.cards.some((c) => c.kind === 'begin') ? ref : undefined;
}

function fileOfPart(rack: Rack, items: readonly CatalogItem[]): SampleRef {
	const text = soundText(rack);
	if (text === undefined) return { reason: 'The part names no sound with s(...): it plays a synth, which has no sample to draw' };
	const sound = oneSound(text);
	if (!sound) return { reason: `s(${text}) plays several sounds or a pattern: the waveform shows one sample` };
	const bank = oneSound(sourceValue(rack, 'bank')?.text ?? '')?.name;
	const full = bank ? `${bank}_${sound.name}` : sound.name;
	const item = items.find((i) => i.kind === 'sound' && i.sound?.toLowerCase() === full.toLowerCase());
	if (!item) return { sound: full, reason: `${full} is not in the sound list (yet): no sample to draw` };
	if (!item.urls?.length) return { sound: full, reason: `${full} is a ${item.soundType ?? 'sound'} with no sample file to draw` };
	const nParam = sourceValue(rack, 'n');
	const n = sound.n ?? (nParam?.kind === 'literal' || nParam?.kind === 'slider' ? (nParam.value ?? 0) : 0);
	const count = item.urls.length;
	const url = item.urls[((Math.round(n) % count) + count) % count] ?? item.urls[0]!;
	return { sound: full, url };
}
