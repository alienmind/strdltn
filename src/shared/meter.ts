// The state of one level meter of the Mixer (src/mixer/meters.ts): the bars fall at a set speed when the sound stops,
// and the peak numbers hold their highest value for a while, as Live's do.

export const METER_FLOOR = -60;
/** How fast a bar falls when the sound stops, in dB a second, about as Live's. */
export const METER_FALL = 24;
/**
 * How long the peak number holds its highest value before it follows the level down. Live's holds until a click, but
 * after a gain fader is pulled down a held number reads as a meter that does not follow. A clip
 * (above 0 dB) still stays orange until a click, so it is not missed.
 */
export const PEAK_HOLD_MS = 3000;

export interface MeterState {
	/** The bars, in dBFS. */
	left: number;
	right: number;
	/** The peak-hold ticks of each bar and when they were set. */
	holdL: number;
	holdR: number;
	holdLAt: number;
	holdRAt: number;
	/** The peak number over both bars and when it was set. */
	hold: number;
	holdAt: number;
	/** It went above 0 dB since the last click. */
	clipped: boolean;
	/** When the last peak came, in ms; 0 before any. */
	at: number;
}

export function emptyMeter(): MeterState {
	return { left: -Infinity, right: -Infinity, holdL: -Infinity, holdR: -Infinity, holdLAt: 0, holdRAt: 0, hold: -Infinity, holdAt: 0, clipped: false, at: 0 };
}

/** A peak of the last moment, left and right in dBFS (`null`: silence), at `now` ms. */
export function feedMeter(state: MeterState, peak: readonly (number | null)[], now: number): void {
	const fall = state.at ? (METER_FALL * (now - state.at)) / 1000 : Infinity;
	const [l = -Infinity, r = -Infinity] = peak.map((v) => (v === null ? -Infinity : v));
	state.left = Math.max(l, state.left - fall);
	state.right = Math.max(r, state.right - fall);
	if (l >= state.holdL || now - state.holdLAt > PEAK_HOLD_MS) {
		state.holdL = l;
		state.holdLAt = now;
	}
	if (r >= state.holdR || now - state.holdRAt > PEAK_HOLD_MS) {
		state.holdR = r;
		state.holdRAt = now;
	}
	const top = Math.max(l, r);
	if (top >= state.hold || now - state.holdAt > PEAK_HOLD_MS) {
		state.hold = top;
		state.holdAt = now;
	}
	if (top > 0) state.clipped = true;
	state.at = now;
}

/** A click on the peak number: the holds start again and the clip mark goes. */
export function clearHold(state: MeterState): void {
	state.hold = state.holdL = state.holdR = -Infinity;
	state.clipped = false;
}

/**
 * What a meter shows, as a key: the bars and the ticks to a quarter of a dB, and the clip mark. Two states with the same
 * key draw the same pixels, so a meter is drawn again only when its key changed.
 */
export function meterPicture(state: MeterState): string {
	const q = (db: number) => (db > METER_FLOOR ? Math.round(db * 4) : -1);
	return `${q(state.left)}:${q(state.right)}:${q(state.holdL)}:${q(state.holdR)}:${state.clipped ? 1 : 0}`;
}

/** The peak number as the meter shows it: dB to two decimals, "-Inf" before any sound. */
export function holdText(state: MeterState): string {
	return Number.isFinite(state.hold) ? state.hold.toFixed(2) : '-Inf';
}
