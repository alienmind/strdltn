// The wave form of a part for the scope card of the Rack: a short stretch of the part's audio, cut to a few points so
// it costs little on its way from the engine to the Devices view.

/** Points of a scope frame. */
export const SCOPE_POINTS = 128;

/**
 * `samples` (an analyser's time-domain data, -1 to 1) cut to `points` values: each the sample of largest size in its
 * stretch, with its sign, so a short peak is not lost between two points. Rounded to 3 decimals for the message.
 */
export function scopeWave(samples: ArrayLike<number>, points = SCOPE_POINTS): number[] {
	const out: number[] = [];
	const stride = samples.length / points;
	for (let i = 0; i < points; i++) {
		let peak = 0;
		const end = Math.min(samples.length, Math.round((i + 1) * stride));
		for (let j = Math.round(i * stride); j < end; j++) {
			const v = samples[j] ?? 0;
			if (Math.abs(v) > Math.abs(peak)) peak = v;
		}
		out.push(Math.round(Math.max(-1, Math.min(1, peak)) * 1000) / 1000);
	}
	return out;
}

/** True for the scope calls of Strudel that a Rack card stands for: `.scope()`, `._scope()`, `.tscope()`. */
export function isScopeCall(name: string): boolean {
	return /^_?t?scope$/.test(name);
}
