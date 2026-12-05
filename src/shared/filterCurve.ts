// The math of the filter curve in the Rack (UX-8): the response of a part's filters, drawn on a log axis from 20 Hz
// to 20 kHz, and the part's live spectrum cut into 64 log bands. No parser and no DOM, so the Devices page and the
// host both use it, and src/shared/filterCurve.test.ts checks it.
//
// What plays is superdough 1.3.0 (read in its source, helpers.mjs `createFilter` and superdough.mjs): `.lpf`, `.hpf`
// and `.bpf` are each one BiquadFilterNode with `Q` set to `lpq`, `hpq` or `bpq` as written (1 when not written), and
// `.ftype('24db')` puts a second identical node in series. `.ftype('ladder')` uses its `ladder-processor` worklet for
// all three, which is a lowpass whatever the type: an `.hpf()` with ladder plays as a lowpass there.
//
// The Web Audio spec reads `Q` of a lowpass and a highpass in dB (alpha = sin(w0) / (2 * 10^(Q/20))) and `Q` of a
// bandpass as a plain number (alpha = sin(w0) / (2 * Q)). Its formulas are the RBJ cookbook's, so `rbjDb` takes the
// plain Q of the cookbook and `bandQ` turns Strudel's number into it. A lowpass at its cutoff is then `lpq` dB loud.

export type FilterType = 'lowpass' | 'highpass' | 'bandpass';
export type FilterSlope = '12db' | '24db' | 'ladder';

/** One filter of a part, as the Rack read it from the code. */
export interface FilterBand {
	type: FilterType;
	/** Hz. A modulated cutoff draws at `freq` (the middle of its range when known) with `ghosts` beside it. */
	freq: number;
	/** Strudel's number as written: `lpq`, `hpq`, `bpq`. 1 when the code has none, superdough's default. */
	q: number;
	/** Where a modulated cutoff or an envelope goes: the curve is drawn dashed there too. */
	ghosts?: number[];
	/** The cutoff is not a plain number or slider: a pattern, a signal. */
	modulated?: boolean;
}

export interface FilterSpec {
	bands: FilterBand[];
	slope: FilterSlope;
	/** `.vowel("a")`: its first three formants are marked on the graph. */
	vowel?: string;
}

export const MIN_HZ = 20;
export const MAX_HZ = 20000;
/** The sample rate the curve is drawn for. 48 kHz is the default of most sound cards; at 44.1 the top octave bends a little more. */
export const DEFAULT_RATE = 48000;

/** 0 at 20 Hz, 1 at 20 kHz. */
export function freqToUnit(freq: number): number {
	return Math.log(Math.max(MIN_HZ, Math.min(MAX_HZ, freq)) / MIN_HZ) / Math.log(MAX_HZ / MIN_HZ);
}

export function unitToFreq(unit: number): number {
	return MIN_HZ * Math.pow(MAX_HZ / MIN_HZ, Math.max(0, Math.min(1, unit)));
}

/** The cookbook's plain Q for Strudel's number on a filter type, as the Web Audio spec reads `BiquadFilterNode.Q`. */
export function bandQ(type: FilterType, q: number): number {
	if (type === 'bandpass') return Math.max(1e-4, q);
	return Math.pow(10, q / 20);
}

/**
 * The magnitude in dB of an RBJ cookbook biquad at `freq`: lowpass, highpass, or the bandpass with a 0 dB peak, as
 * BiquadFilterNode implements them. `q` is the cookbook's plain Q.
 */
export function rbjDb(type: FilterType, cutoff: number, q: number, freq: number, rate = DEFAULT_RATE): number {
	const nyquist = rate / 2;
	const f0 = Math.max(1, Math.min(nyquist * 0.9999, cutoff));
	const w0 = (2 * Math.PI * f0) / rate;
	const cos0 = Math.cos(w0);
	const alpha = Math.sin(w0) / (2 * q);
	let b0: number, b1: number, b2: number;
	if (type === 'lowpass') {
		b0 = (1 - cos0) / 2;
		b1 = 1 - cos0;
		b2 = (1 - cos0) / 2;
	} else if (type === 'highpass') {
		b0 = (1 + cos0) / 2;
		b1 = -(1 + cos0);
		b2 = (1 + cos0) / 2;
	} else {
		b0 = alpha;
		b1 = 0;
		b2 = -alpha;
	}
	const a0 = 1 + alpha;
	const a1 = -2 * cos0;
	const a2 = 1 - alpha;
	// H(z) at z = e^(jw): numerator and denominator as complex numbers.
	const w = (2 * Math.PI * Math.min(freq, nyquist)) / rate;
	const c1 = Math.cos(w);
	const s1 = Math.sin(w);
	const c2 = Math.cos(2 * w);
	const s2 = Math.sin(2 * w);
	const nr = b0 + b1 * c1 + b2 * c2;
	const ni = -(b1 * s1 + b2 * s2);
	const dr = a0 + a1 * c1 + a2 * c2;
	const di = -(a1 * s1 + a2 * s2);
	const magnitude = Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di));
	return 20 * Math.log10(Math.max(1e-12, magnitude));
}

/**
 * superdough's ladder, approximated: four one-pole stages with feedback `k = min(8, q * 0.13)` and its makeup gain
 * `min(1.75, 1 + k)`, as an analog 4-pole ladder H = makeup / ((1 + j f/fc)^4 + k). The real one has tanh stages and
 * self-oscillates; this draws its slope and its peak, not its exact level. The graph labels it approximate.
 */
export function ladderDb(cutoff: number, q: number, freq: number): number {
	const k = Math.min(3.9, Math.min(8, Math.max(0, q) * 0.13));
	const makeup = Math.min(1.75, 1 + k);
	const x = freq / Math.max(1, cutoff);
	// (1 + jx)^4 = 1 - 6x^2 + x^4 + j(4x - 4x^3)
	const re = 1 - 6 * x * x + x ** 4 + k;
	const im = 4 * x - 4 * x ** 3;
	return 20 * Math.log10(Math.max(1e-12, makeup / Math.sqrt(re * re + im * im)));
}

/** One band's dB at `freq`, with the part's slope. */
export function bandDb(band: FilterBand, slope: FilterSlope, freq: number, rate = DEFAULT_RATE): number {
	if (slope === 'ladder') return ladderDb(band.freq, band.q, freq);
	const db = rbjDb(band.type, band.freq, bandQ(band.type, band.q), freq, rate);
	return slope === '24db' ? 2 * db : db;
}

/** All the part's filters in series: their dB add up. */
export function responseDb(spec: FilterSpec, freq: number, rate = DEFAULT_RATE): number {
	return spec.bands.reduce((sum, band) => sum + bandDb(band, spec.slope, freq, rate), 0);
}

export interface CurvePoint {
	freq: number;
	db: number;
}

/** `count` points from 20 Hz to 20 kHz, evenly spaced on the log axis. */
export function curvePoints(spec: FilterSpec, count = 128, rate = DEFAULT_RATE): CurvePoint[] {
	const points: CurvePoint[] = [];
	for (let i = 0; i < count; i++) {
		const freq = unitToFreq(count === 1 ? 0 : i / (count - 1));
		points.push({ freq, db: responseDb(spec, freq, rate) });
	}
	return points;
}

/** The curve in numbers, rounded: `count` points and each band's dB at its own cutoff. What the host reports to the test. */
export function curveReport(spec: FilterSpec, count = 64): { points: CurvePoint[]; atCutoff: { type: FilterType; freq: number; db: number }[] } {
	return {
		points: curvePoints(spec, count).map((p) => ({ freq: Math.round(p.freq * 10) / 10, db: Math.round(p.db * 100) / 100 })),
		atCutoff: spec.bands.map((band) => ({ type: band.type, freq: band.freq, db: Math.round(bandDb(band, spec.slope, band.freq) * 100) / 100 })),
	};
}

/** The curves drawn dashed: one per ghost of each band, the other bands where they are. */
export function ghostSpecs(spec: FilterSpec): FilterSpec[] {
	const out: FilterSpec[] = [];
	spec.bands.forEach((band, i) => {
		for (const freq of band.ghosts ?? []) out.push({ ...spec, bands: spec.bands.map((b, j) => (j === i ? { ...b, freq } : b)) });
	});
	return out;
}

/**
 * The first three formants of a vowel, as superdough's `vowelFormant` table has them (superdough 1.3.0 vowel.mjs,
 * which credits WebDirt). Undefined for a vowel it does not know or one that is not a plain letter.
 */
const FORMANTS: Record<string, [number, number, number]> = {
	a: [660, 1120, 2750],
	e: [440, 1800, 2700],
	i: [270, 1850, 2900],
	o: [430, 820, 2700],
	u: [370, 630, 2750],
	ae: [650, 1515, 2400],
	aa: [560, 900, 2570],
	oe: [500, 1430, 2300],
	ue: [250, 1750, 2150],
	y: [400, 1460, 2400],
	uh: [600, 1250, 2100],
	un: [500, 1240, 2280],
	en: [600, 1480, 2450],
	an: [700, 1050, 2500],
	on: [500, 1080, 2350],
};

export function formants(vowel: string | undefined): [number, number, number] | undefined {
	return vowel ? FORMANTS[vowel.trim().toLowerCase()] : undefined;
}

/** The bands of a spectrum frame of the Rack. */
export const SPECTRUM_BANDS = 64;

/** A spectrum frame of silence. */
export function flatSpectrum(): number[] {
	return new Array<number>(SPECTRUM_BANDS).fill(0);
}

/**
 * An AnalyserNode's `getByteFrequencyData` (frequencyBinCount values, bin k at k * rate / fftSize) cut into `count`
 * bands evenly spaced on the log axis from 20 Hz to 20 kHz: the loudest bin of each band. A band narrower than one
 * bin (the low ones, about 23 Hz a bin at fftSize 2048 and 48 kHz) takes the bin its middle falls in.
 */
export function spectrumBins(data: ArrayLike<number>, rate: number, count = SPECTRUM_BANDS): number[] {
	const n = data.length;
	const binHz = rate / (2 * n);
	const out: number[] = [];
	for (let i = 0; i < count; i++) {
		const lo = unitToFreq(i / count);
		const hi = unitToFreq((i + 1) / count);
		let k0 = Math.max(0, Math.ceil(lo / binHz - 0.5));
		let k1 = Math.min(n - 1, Math.floor(hi / binHz - 0.5));
		if (k1 < k0) k0 = k1 = Math.min(n - 1, Math.round(Math.sqrt(lo * hi) / binHz));
		let peak = 0;
		for (let k = k0; k <= k1; k++) peak = Math.max(peak, data[k] ?? 0);
		out.push(peak);
	}
	return out;
}
