// The delay between the speakers and an input, measured: a short test sound is played, the input hears it, and the place
// where the two fit best is the delay. What a browser reports of its delays is an estimate and leaves parts out.

const SOUND_SECONDS = 0.05;
const LOWEST = 500;
const HIGHEST = 5000;
/** How well the two have to fit, 1 is the same sound: noise of the same length stays far below. */
const LEAST_FIT = 0.4;

/** The test sound: a tone that rises from 500 to 5000 Hz, which fits itself at one place only. */
export function delaySound(rate: number): Float32Array {
	const frames = Math.round(SOUND_SECONDS * rate);
	return Float32Array.from({ length: frames }, (_, i) => {
		const t = i / rate;
		const turns = LOWEST * t + ((HIGHEST - LOWEST) * t * t) / (2 * SOUND_SECONDS);
		return Math.sin(2 * Math.PI * turns) * Math.sin((Math.PI * i) / frames);
	});
}

/**
 * Seconds from the start of `heard` to `sound` in it, or undefined when it is not in there. `heard` starts when the
 * sound was scheduled, so that time is the delay.
 */
export function soundDelay(sound: Float32Array, heard: Float32Array, rate: number): number | undefined {
	const length = sound.length;
	const energy = sound.reduce((sum, value) => sum + value * value, 0);
	let around = heard.subarray(0, length).reduce((sum, value) => sum + value * value, 0);
	let best = { at: -1, fit: LEAST_FIT };
	for (let at = 0; at + length <= heard.length; at++) {
		let product = 0;
		for (let i = 0; i < length; i++) product += (sound[i] ?? 0) * (heard[at + i] ?? 0);
		// A speaker or a microphone with its poles the other way round gives the same sound upside down.
		const fit = around > 1e-9 ? Math.abs(product) / Math.sqrt(energy * around) : 0;
		if (fit > best.fit) best = { at, fit };
		around += (heard[at + length] ?? 0) ** 2 - (heard[at] ?? 0) ** 2;
	}
	return best.at < 0 ? undefined : best.at / rate;
}
