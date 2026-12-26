// Wavetable: superdough's wavetable oscillator. Its position in the table and its warp are a device each, both with an
// envelope and an LFO of their own, as the two pages of Live's Wavetable.
import type { ComponentCard, RackComponentSpec } from '../types.ts';

const STAGES: readonly (readonly [string, string])[] = [['attack', 'att'], ['decay', 'dec'], ['sustain', 'sus'], ['release', 'rel']];

/** The calls of one of the two: its LFO, then its envelope. */
const movers = (p: string) => [...['rate', 'depth', 'shape', 'sync', 'skew', 'dc', 'env'].map((n) => `${p}${n}`), ...STAGES.map(([n]) => `${p}${n}`)];
const aliases = (p: string) => Object.fromEntries(STAGES.map(([long, short]) => [`${p}${short}`, `${p}${long}`]));

const wavetable: ComponentCard = {
	kind: 'wt',
	title: 'Wavetable',
	summary: 'Wavetable: the place in the table the oscillator reads (wt), moved by an LFO and an envelope.',
	section: 'source',
	order: 3,
	calls: ['wt', ...movers('wt'), 'wtphaserand'],
	aliases: { wavetablePosition: 'wt', wavetablePhaseRand: 'wtphaserand', ...aliases('wt') },
	add: '.wt(.5).wtrate(.5).wtdepth(.4)',
	shown: 4,
};

const warp: ComponentCard = {
	kind: 'warp',
	title: 'Warp',
	summary: 'Warp: bends the way the oscillator reads its wave (warp, by warpmode), moved by an LFO and an envelope.',
	section: 'source',
	order: 4,
	calls: ['warp', 'warpmode', ...movers('warp')],
	aliases: { wavetableWarp: 'warp', wavetableWarpMode: 'warpmode', ...aliases('warp') },
	add: '.warp(.5).warpmode("asym")',
	shown: 4,
};

export const wt: RackComponentSpec = { method: 'wt', cards: [wavetable, warp] };
