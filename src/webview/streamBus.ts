// The effects of a line on a firmware's sound. A firmware plays one
// continuous stream per id and orbit, not a voice per note, so superdough's per-note chain never
// sees it: `.lpf()`, `.room()` or `.gain()` on a `vibefm1` or `fm1` line did nothing. Each copy
// gets one persistent chain instead, as superdough's `djf` is one per orbit:
//
//   firmware node -> hpf -> lpf -> pan -> gain -> orbit's sum
//                                          \-> room send -> the orbit's reverb
//                                          \-> delay send -> the orbit's delay
//
// Every note sets the chain's values at the note's time, so a pattern of values (`lpf("<400
// 2000>")`) moves the filter in time. A value the note does not carry goes back to neutral: a
// line that loses its `.lpf()` opens the filter again. Two chains on one copy (same firmware,
// same orbit) share it, and the last note wins; give them their own orbits to set them apart.

/** The values of a note this chain reads. Strudel's names and their aliases. */
export interface StreamFx {
	lpf?: number;
	lpq?: number;
	hpf?: number;
	hpq?: number;
	pan?: number;
	gain?: number;
	room?: number;
	roomsize?: number;
	roomfade?: number;
	roomlp?: number;
	roomdim?: number;
	delay?: number;
	delaytime?: number;
	delayfeedback?: number;
}

const NEUTRAL_LPF = 20000;
const NEUTRAL_HPF = 10;
/** Butterworth: a filter at a neutral frequency then colours nothing. */
const NEUTRAL_Q = 0.7071;
/** Strudel's delay defaults (superdough 1.3.0): a dotted eighth (3/16 of a cycle) and feedback 0.5. */
const DELAY_SYNC = 3 / 16;
const DELAY_FEEDBACK = 0.5;
/** Time constant of each change: short enough to follow a pattern, long enough not to click. */
const GLIDE = 0.005;

const num = (value: unknown): number | undefined => {
	const n = typeof value === 'string' ? Number(value) : value;
	return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};

/** The effect values of a hap, with Strudel's aliases resolved. Pure, for the unit test. */
export function streamFx(value: Record<string, unknown>): StreamFx {
	return {
		lpf: num(value.lpf ?? value.cutoff ?? value.ctf ?? value.lp),
		lpq: num(value.lpq ?? value.resonance),
		hpf: num(value.hpf ?? value.hcutoff ?? value.hp),
		hpq: num(value.hpq ?? value.hresonance),
		pan: num(value.pan),
		gain: num(value.gain),
		room: num(value.room),
		roomsize: num(value.roomsize ?? value.size ?? value.sz),
		roomfade: num(value.roomfade),
		roomlp: num(value.roomlp),
		roomdim: num(value.roomdim),
		delay: num(value.delay),
		delaytime: num(value.delaytime ?? value.delayt),
		delayfeedback: num(value.delayfeedback ?? value.delayfb ?? value.dfb),
	};
}

/** What the chain needs of superdough's orbit (`Orbit` in superdoughoutput.mjs of superdough 1.3.0). */
export interface OrbitLike {
	summingNode: AudioNode;
	getReverb(size?: number, fade?: number, lp?: number, dim?: number): AudioNode;
	getDelay(time: number, feedback: number, t: number): AudioNode;
}

export interface StreamBus {
	/** Where the firmware's node connects. */
	readonly input: AudioNode;
	/** After the gain: where a chain's level meter listens, so the Mixer's fader moves the meter too. */
	readonly post: AudioNode;
	/** Sets the chain for a note at audio time `t`. `cps`: the song's tempo, for a delay in time with it. */
	apply(t: number, value: Record<string, unknown>, cps: number): void;
	dispose(): void;
}

/** A filter that lets everything through until the stream asks for one. */
function neutralFilter(ac: BaseAudioContext, type: BiquadFilterType, frequency: number): BiquadFilterNode {
	const filter = ac.createBiquadFilter();
	filter.type = type;
	filter.frequency.value = frequency;
	filter.Q.value = NEUTRAL_Q;
	return filter;
}

/** A send to the orbit's reverb or delay, closed until the stream opens it. */
function closedSend(ac: BaseAudioContext): GainNode {
	const send = ac.createGain();
	send.gain.value = 0;
	return send;
}

export function createStreamBus(ac: BaseAudioContext, orbit: OrbitLike): StreamBus {
	const input = ac.createGain();
	const hpf = neutralFilter(ac, 'highpass', NEUTRAL_HPF);
	const lpf = neutralFilter(ac, 'lowpass', NEUTRAL_LPF);
	const pan = ac.createStereoPanner();
	const gain = ac.createGain();
	const roomSend = closedSend(ac);
	const delaySend = closedSend(ac);
	input.connect(hpf).connect(lpf).connect(pan).connect(gain).connect(orbit.summingNode);
	gain.connect(roomSend);
	gain.connect(delaySend);
	// The orbit makes its reverb and delay on first use, and may make them again: the sends follow.
	let reverb: AudioNode | undefined;
	let delay: AudioNode | undefined;

	const set = (param: AudioParam, target: number, t: number) => {
		if (Math.abs(param.value - target) < 1e-6) return;
		param.setTargetAtTime(target, Math.max(t, ac.currentTime), GLIDE);
	};

	return {
		input,
		post: gain,
		apply(t, value, cps) {
			const fx = streamFx(value);
			const nyquist = ac.sampleRate / 2 - 100;
			set(hpf.frequency, Math.max(NEUTRAL_HPF, Math.min(nyquist, fx.hpf ?? NEUTRAL_HPF)), t);
			set(hpf.Q, fx.hpf !== undefined ? Math.max(0.0001, fx.hpq ?? 1) : NEUTRAL_Q, t);
			set(lpf.frequency, Math.max(NEUTRAL_HPF, Math.min(nyquist, fx.lpf ?? NEUTRAL_LPF)), t);
			set(lpf.Q, fx.lpf !== undefined ? Math.max(0.0001, fx.lpq ?? 1) : NEUTRAL_Q, t);
			// Strudel's pan is 0 (left) to 1 (right), 0.5 in the middle.
			set(pan.pan, Math.max(-1, Math.min(1, (fx.pan ?? 0.5) * 2 - 1)), t);
			set(gain.gain, Math.max(0, fx.gain ?? 1), t);
			const room = Math.max(0, fx.room ?? 0);
			if (room > 0) {
				// The same arguments as superdough passes, so a firmware and the notes of its orbit share one reverb.
				const node = orbit.getReverb(fx.roomsize, fx.roomfade, fx.roomlp, fx.roomdim);
				if (node !== reverb) {
					if (reverb) roomSend.disconnect(reverb);
					roomSend.connect(node);
					reverb = node;
				}
			}
			set(roomSend.gain, room, t);
			const wet = Math.max(0, fx.delay ?? 0);
			if (wet > 0) {
				const time = fx.delaytime ?? (cps > 0 ? DELAY_SYNC / cps : 0.25);
				const node = orbit.getDelay(time, Math.max(0, Math.min(0.98, fx.delayfeedback ?? DELAY_FEEDBACK)), t);
				if (node !== delay) {
					if (delay) delaySend.disconnect(delay);
					delaySend.connect(node);
					delay = node;
				}
			}
			set(delaySend.gain, wet, t);
		},
		dispose() {
			for (const node of [input, hpf, lpf, pan, gain, roomSend, delaySend]) node.disconnect();
		},
	};
}
