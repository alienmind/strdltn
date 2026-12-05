// The arithmetic of a sample's waveform picture, shared by the Library's Details pane and the Rack's Sampler card:
// peaks per bar over the part of the sample in view, the marks a hand drags on it (begin, end, the loop), the zoom
// around the pointer and the code a trim writes. The widget that draws it is src/ui/waveform.ts.

export interface TrimRange {
	begin: number;
	end: number;
}

/** The marks on a sample, as fractions of its length: what superdough's `begin`, `end`, `loopBegin`, `loopEnd` say. */
export interface WaveMarks extends TrimRange {
	loopBegin?: number;
	loopEnd?: number;
}

export type WaveMark = 'begin' | 'end' | 'loopBegin' | 'loopEnd';

/** The closest two marks may come, so a handle can always be grabbed again. */
export const MARK_GAP = 0.02;

/** `bins` peak amplitudes (0..1) of `data` over the part `[viewStart, viewEnd]` of it. */
export function samplePeaks(data: ArrayLike<number>, bins: number, viewStart: number, viewEnd: number): Float32Array {
	const out = new Float32Array(Math.max(0, bins));
	const total = data.length;
	if (!total || !bins) return out;
	const startIdx = Math.floor(viewStart * total);
	const endIdx = Math.max(startIdx + 1, Math.ceil(viewEnd * total));
	const span = endIdx - startIdx;
	for (let i = 0; i < bins; i++) {
		const a = startIdx + Math.floor((i * span) / bins);
		const b = Math.max(a + 1, startIdx + Math.floor(((i + 1) * span) / bins));
		let peak = 0;
		// A long sample is read every few samples: the picture is a bar a few pixels wide.
		const step = Math.max(1, Math.floor((b - a) / 64));
		for (let j = a; j < b && j < total; j += step) {
			const v = Math.abs(data[j] ?? 0);
			if (v > peak) peak = v;
		}
		out[i] = peak;
	}
	return out;
}

/** `.begin(x).end(y)` for a trim, rounded to hundredths; nothing for the whole sample. */
export function trimSuffix(trim: TrimRange): string {
	const b = Math.round(trim.begin * 100) / 100;
	const e = Math.round(trim.end * 100) / 100;
	let out = '';
	if (b > 0) out += `.begin(${b})`;
	if (e < 1) out += `.end(${e})`;
	return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Mark `which` moved to `frac`: begin stays before end, and the loop's begin before its end, `MARK_GAP` apart. The
 * loop is not kept inside begin and end: superdough plays it as written, and the code may say otherwise.
 */
export function moveMark(marks: WaveMarks, which: WaveMark, frac: number): WaveMarks {
	const f = clamp(frac, 0, 1);
	if (which === 'begin') return { ...marks, begin: clamp(f, 0, marks.end - MARK_GAP) };
	if (which === 'end') return { ...marks, end: clamp(f, marks.begin + MARK_GAP, 1) };
	if (which === 'loopBegin') return { ...marks, loopBegin: clamp(f, 0, (marks.loopEnd ?? 1) - MARK_GAP) };
	return { ...marks, loopEnd: clamp(f, (marks.loopBegin ?? 0) + MARK_GAP, 1) };
}

/** What is in view: the zoom (1 to 8) and where the view starts, as a fraction of the sample. */
export interface WaveView {
	zoom: number;
	start: number;
}

export const MAX_ZOOM = 8;

/** A wheel notch at `anchor` (a fraction of the sample): zoom in (`up`) or out by 1.35, keeping the anchor in place. */
export function zoomAt(view: WaveView, anchor: number, up: boolean): WaveView {
	const factor = up ? 1.35 : 1 / 1.35;
	const zoom = clamp(view.zoom * factor, 1, MAX_ZOOM);
	const span = 1 / zoom;
	const rel = (anchor - view.start) / (1 / (zoom / factor));
	return { zoom, start: clamp(anchor - rel * span, 0, 1 - span) };
}

/** Where `frac` of the sample is across the view, from 0 (left edge) to 1 (right edge); outside the view below 0 or above 1. */
export function viewPosition(view: WaveView, frac: number): number {
	return (frac - view.start) * view.zoom;
}

/** The fraction of the sample at `rel` across the view (0 to 1). */
export function viewFraction(view: WaveView, rel: number): number {
	return clamp(view.start + clamp(rel, 0, 1) / view.zoom, 0, 1);
}
