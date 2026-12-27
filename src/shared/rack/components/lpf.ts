// The filters of superdough: low-pass, high-pass and band-pass with their Q and envelope, the slope (`ftype`) and the
// vowel. The page draws them as one Filter device with the curve (src/devices/components/lpf.ts), and the model gives
// the curve's spec (`filterOf`).
import type { FilterBand, FilterSlope, FilterSpec, FilterType } from '../../filterCurve.ts';
import type { RackCard, RackComponentSpec } from '../types.ts';

const env = (p: string) => [`${p}env`, `${p}attack`, `${p}decay`, `${p}sustain`, `${p}release`];
/** The LFO of a cutoff. */
const lfo = (p: string) => ['rate', 'depth', 'depthfrequency', 'sync', 'shape', 'skew', 'dc'].map((n) => `${p}${n}`);
const envAliases = (p: string) => ({ [`${p}e`]: `${p}env`, [`${p}a`]: `${p}attack`, [`${p}d`]: `${p}decay`, [`${p}s`]: `${p}sustain`, [`${p}r`]: `${p}release` });

export const lpf: RackComponentSpec = {
	method: 'lpf',
	cards: [
		{
			kind: 'lpf',
			title: 'Low-pass',
			summary: 'Low-pass filter: lets the lows through and cuts above the cutoff, with its resonance and envelope.',
			section: 'audio',
			order: 10,
			calls: ['lpf', 'lpq', ...env('lp'), ...lfo('lp')],
			aliases: { cutoff: 'lpf', ctf: 'lpf', lp: 'lpf', resonance: 'lpq', lpdepthfreq: 'lpdepthfrequency', ...envAliases('lp') },
			add: '.lpf(1200).lpq(2)',
		},
		{
			kind: 'hpf',
			title: 'High-pass',
			summary: 'High-pass filter: lets the highs through and cuts below the cutoff, with its resonance and envelope.',
			section: 'audio',
			order: 11,
			calls: ['hpf', 'hpq', ...env('hp'), ...lfo('hp')],
			aliases: { hcutoff: 'hpf', hp: 'hpf', hresonance: 'hpq', hpdepthfreq: 'hpdepthfrequency', ...envAliases('hp') },
			add: '.hpf(150).hpq(1)',
		},
		{
			kind: 'bpf',
			title: 'Band-pass',
			summary: 'Band-pass filter: keeps a band around the cutoff, with its Q and envelope.',
			section: 'audio',
			order: 12,
			calls: ['bpf', 'bpq', ...env('bp'), ...lfo('bp')],
			aliases: { bandf: 'bpf', bp: 'bpf', bandq: 'bpq', bpdepthfreq: 'bpdepthfrequency', ...envAliases('bp') },
			add: '.bpf(1000).bpq(2)',
		},
		{ kind: 'ftype', title: 'Slope', summary: 'Slope of the filters: 12 dB, 24 dB or the ladder with its drive, and where the filter envelope is centered (fanchor).', section: 'audio', order: 13, calls: ['ftype', 'drive', 'fanchor'], shown: 0, add: ".ftype('24db')" },
		{ kind: 'vowel', title: 'Vowel', summary: 'Vowel: a formant filter that makes the sound speak a vowel.', section: 'audio', order: 14, calls: ['vowel'], add: '.vowel("a")' },
	],
};

/** The bands of the curve: the card kind, the band type of filterCurve.ts, and the calls of its cutoff, Q and envelope. */
export const FILTER_BANDS: readonly { kind: string; type: FilterType; freq: string; q: string; env: string }[] = [
	{ kind: 'hpf', type: 'highpass', freq: 'hpf', q: 'hpq', env: 'hpenv' },
	{ kind: 'bpf', type: 'bandpass', freq: 'bpf', q: 'bpq', env: 'bpenv' },
	{ kind: 'lpf', type: 'lowpass', freq: 'lpf', q: 'lpq', env: 'lpenv' },
];

/** The numbers a modulated cutoff goes between: `sine.range(200, 2000)`, `"<400 800>"`. At most four. */
function ghostsOf(text: string | undefined): number[] {
	if (!text) return [];
	const range = /\.range\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(text);
	if (range) return [Number(range[1]), Number(range[2])].filter((n) => n > 0);
	const mini = /^\s*["'`]([^"'`]*)["'`]\s*$/.exec(text)?.[1];
	if (mini !== undefined && /^[\d.\s<>[\]~,*!@_|]+$/.test(mini)) return (mini.match(/\d+\.?\d*|\.\d+/g) ?? []).map(Number).filter((n) => n >= 20).slice(0, 4);
	return [];
}

function bandOf(live: RackCard[], { kind, type, freq, q, env }: (typeof FILTER_BANDS)[number]): FilterBand | undefined {
	const card = live.find((c) => c.kind === kind);
	const cutoff = card?.params.find((p) => p.name === freq);
	if (!card || !cutoff || cutoff.kind === 'missing') return undefined;
	const qParam = card.params.find((p) => p.name === q);
	const ghosts = cutoff.kind === 'modulated' ? ghostsOf(cutoff.text) : [];
	const value = cutoff.value ?? (ghosts.length ? Math.sqrt(Math.min(...ghosts) * Math.max(...ghosts)) : 1000);
	const envelope = card.params.find((p) => p.name === env);
	if (envelope?.value) ghosts.push(Math.min(20000, value * Math.pow(2, Math.abs(envelope.value))));
	return { type, freq: value, q: qParam?.value ?? 1, ...(ghosts.length ? { ghosts } : {}), ...(cutoff.kind === 'modulated' ? { modulated: true } : {}) };
}

/** The filter cards as one curve: the cutoffs and Qs, the slope, the vowel, and where envelopes and patterns move them. */
export function filterOf(cards: RackCard[]): { filter?: FilterSpec } {
	const live = cards.filter((c) => !c.bypassed);
	const bands = FILTER_BANDS.flatMap((band) => bandOf(live, band) ?? []);
	const slopeText = live.find((c) => c.kind === 'ftype')?.params.find((p) => p.name === 'ftype')?.text?.replace(/["'`]/g, '').trim();
	const slope: FilterSlope = slopeText === '24db' || slopeText === '2' ? '24db' : slopeText === 'ladder' || slopeText === '1' ? 'ladder' : '12db';
	const vowelText = live.find((c) => c.kind === 'vowel')?.params[0]?.text?.replace(/["'`]/g, '').trim();
	if (!bands.length && !vowelText) return {};
	return { filter: { bands, slope, ...(vowelText ? { vowel: vowelText } : {}) } };
}
