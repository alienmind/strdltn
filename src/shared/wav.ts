// A take of the recorder (src/webview/recorder.ts) into a WAV file: the blocks of each channel joined, measured, scaled.

/** The blocks of one channel as one, from frame `from` for `count` frames. */
export function joinFrames(blocks: Float32Array[], from = 0, count = Infinity): Float32Array {
	const all = new Float32Array(blocks.reduce((n, b) => n + b.length, 0));
	let at = 0;
	for (const b of blocks) {
		all.set(b, at);
		at += b.length;
	}
	return all.subarray(Math.min(from, all.length), Math.min(all.length, from + count));
}

/** The loudest sample of the channels, 1 is full scale. */
export function peakOf(channels: Float32Array[]): number {
	let peak = 0;
	for (const c of channels) for (const v of c) peak = Math.max(peak, Math.abs(v));
	return peak;
}

/** Scales the channels in place by `scale`. */
export function scaleFrames(channels: Float32Array[], scale: number): void {
	if (scale !== 1) for (const c of channels) for (let i = 0; i < c.length; i++) c[i] = (c[i] ?? 0) * scale;
}

/** The 44 bytes in front of a 16-bit stereo WAV of `frames` frames at `rate`. */
export function wavHeader(frames: number, rate: number): Uint8Array {
	const out = new DataView(new ArrayBuffer(44));
	const text = (at: number, s: string) => [...s].forEach((c, i) => out.setUint8(at + i, c.charCodeAt(0)));
	text(0, 'RIFF');
	out.setUint32(4, 36 + frames * 4, true);
	text(8, 'WAVEfmt ');
	out.setUint32(16, 16, true);
	out.setUint16(20, 1, true);
	out.setUint16(22, 2, true);
	out.setUint32(24, rate, true);
	out.setUint32(28, rate * 4, true);
	out.setUint16(32, 4, true);
	out.setUint16(34, 16, true);
	text(36, 'data');
	out.setUint32(40, frames * 4, true);
	return new Uint8Array(out.buffer);
}

const sample = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);

/** A 16-bit stereo WAV of two channels, as the levels are: above full scale it clips, as the speakers would. */
export function wavOf(left: Float32Array, right: Float32Array, rate: number): Uint8Array {
	const frames = left.length;
	const bytes = new Uint8Array(44 + frames * 4);
	bytes.set(wavHeader(frames, rate));
	const out = new DataView(bytes.buffer);
	for (let i = 0; i < frames; i++) {
		out.setInt16(44 + i * 4, sample(left[i] ?? 0), true);
		out.setInt16(46 + i * 4, sample(right[i] ?? 0), true);
	}
	return bytes;
}

/** One part of a take as 16-bit stereo samples, and the loudest sample in it before clipping. */
export interface PcmPart {
	bytes: Uint8Array;
	peak: number;
}

/**
 * Frames `from` to `from + count` of the recorder's blocks as 16-bit stereo samples (a WAV without its header), at most
 * `partFrames` frames a part. The blocks are read where they are: a take of minutes is never joined into one array,
 * and each part costs the page a few ms, so the engine page sends a long take without a gap in its sound.
 */
export function* pcmParts(left: readonly Float32Array[], right: readonly Float32Array[], from: number, count: number, partFrames: number): Generator<PcmPart> {
	let skip = Math.max(0, from);
	let remaining = Math.max(0, count);
	let out = new DataView(new ArrayBuffer(Math.min(partFrames, remaining) * 4));
	let at = 0;
	let peak = 0;
	for (let b = 0; b < left.length && remaining > 0; b++) {
		const l = left[b] ?? new Float32Array(0);
		const r = right[b] ?? new Float32Array(0);
		for (let i = Math.min(skip, l.length); i < l.length && remaining > 0; i++) {
			const lv = l[i] ?? 0;
			const rv = r[i] ?? 0;
			peak = Math.max(peak, Math.abs(lv), Math.abs(rv));
			out.setInt16(at * 4, sample(lv), true);
			out.setInt16(at * 4 + 2, sample(rv), true);
			at++;
			remaining--;
			if (at * 4 === out.byteLength) {
				yield { bytes: new Uint8Array(out.buffer), peak };
				out = new DataView(new ArrayBuffer(Math.min(partFrames, remaining) * 4));
				at = 0;
				peak = 0;
			}
		}
		skip = Math.max(0, skip - l.length);
	}
	if (at) yield { bytes: new Uint8Array(out.buffer, 0, at * 4), peak };
}
