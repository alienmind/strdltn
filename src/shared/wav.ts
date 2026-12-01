// A take of the recorder (src/webview/main.ts) into a WAV file: the blocks of each channel joined, measured, scaled.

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

/** A 16-bit stereo WAV of two channels, as the levels are: above full scale it clips, as the speakers would. */
export function wavOf(left: Float32Array, right: Float32Array, rate: number): Uint8Array {
	const frames = left.length;
	const out = new DataView(new ArrayBuffer(44 + frames * 4));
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
	const sample = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
	for (let i = 0; i < frames; i++) {
		out.setInt16(44 + i * 4, sample(left[i] ?? 0), true);
		out.setInt16(46 + i * 4, sample(right[i] ?? 0), true);
	}
	return new Uint8Array(out.buffer);
}
