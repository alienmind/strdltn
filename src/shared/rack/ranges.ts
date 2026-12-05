// What a knob of the Rack turns between. First the table of the calls we know (KNOWN: superdough's controls, the pattern
// FX, the Source numbers), by the name the Rack writes and by argument; then what upstream's reference says of an
// argument ("between 0 and 1", "in Hz"); then a range around the value the code writes. So a function upstream adds
// later gets a knob that turns without a line here.
//
// To change the behavior, add a case to ranges.test.ts first.
import type { ParamSpec, SignatureParam } from './types.ts';

const time = (label: string, def: number, max = 2): ParamSpec => ({ label, min: 0, max, def });
const unit = (label: string, def: number): ParamSpec => ({ label, min: 0, max: 1, def });
const freq = (label: string, def: number): ParamSpec => ({ label, min: 20, max: 20000, def, log: true, step: 1 });
const whole = (label: string, min: number, max: number, def: number): ParamSpec => ({ label, min, max, def, step: 1 });
const factor = (label: string, min: number): ParamSpec => ({ label, min, max: 16, def: 2 });
export const text = (label: string): ParamSpec => ({ label, min: 0, max: 1, def: 0, text: true });

const pulses = whole('Pulses', 0, 16, 3);
const steps = whole('Steps', 1, 16, 8);
const cycles = whole('Cycles', 1, 16, 4);
const pieces = whole('Pieces', 1, 64, 4);
const envelope = (prefix: string): Record<string, ParamSpec[]> => ({
	[`${prefix}env`]: [{ label: 'Env', min: -8, max: 8, def: 0 }],
	[`${prefix}attack`]: [time('Attack', 0.005)],
	[`${prefix}decay`]: [time('Decay', 0.14)],
	[`${prefix}sustain`]: [unit('Sustain', 0)],
	[`${prefix}release`]: [time('Release', 0.1)],
});

/**
 * The calls we know, by argument. The controls are superdough 1.3.0's (the names of @strudel/core 1.2.6's
 * `registerControl` calls in controls.mjs), the pattern FX @strudel/core's.
 */
export const KNOWN: Readonly<Record<string, readonly ParamSpec[]>> = {
	// The Amp Envelope.
	attack: [time('Attack', 0.001)],
	decay: [time('Decay', 0.1)],
	sustain: [unit('Sustain', 1)],
	release: [time('Release', 0.01, 4)],
	gain: [{ label: 'Gain', min: 0, max: 2, def: 1 }],
	velocity: [unit('Velocity', 1)],
	// FM, Unison and the Pitch Envelope at the source, with superdough's defaults.
	fmi: [{ label: 'Index', min: 0, max: 16, def: 0 }],
	fmh: [{ label: 'Ratio', min: 0.25, max: 16, def: 1 }],
	fmwave: [text('Wave')],
	fmenv: [text('Env')],
	fmattack: [time('Attack', 0.001)],
	fmdecay: [time('Decay', 0.001)],
	fmsustain: [unit('Sustain', 1)],
	fmrelease: [time('Release', 0.01)],
	detune: [unit('Detune', 0.18)],
	unison: [whole('Voices', 1, 16, 5)],
	spread: [unit('Spread', 0.6)],
	penv: [{ label: 'Semitones', min: -48, max: 48, def: 1 }],
	pattack: [time('Attack', 0.2)],
	pdecay: [time('Decay', 0.001)],
	psustain: [unit('Sustain', 1)],
	prelease: [time('Release', 0.001)],
	pcurve: [whole('Curve', 0, 1, 0)],
	panchor: [unit('Anchor', 1)],
	// The Sampler: fractions of the sample, its speed (negative plays it backwards) and how it is cut short.
	begin: [unit('Begin', 0)],
	end: [unit('End', 1)],
	speed: [{ label: 'Speed', min: -4, max: 4, def: 1 }],
	loop: [whole('Loop', 0, 1, 0)],
	loopBegin: [unit('Loop start', 0)],
	loopEnd: [unit('Loop end', 1)],
	clip: [{ label: 'Clip', min: 0, max: 4, def: 1 }],
	cut: [whole('Cut group', 0, 16, 0)],
	// The filters.
	lpf: [freq('Freq', 1000)],
	lpq: [{ label: 'Q', min: 0, max: 30, def: 1 }],
	...envelope('lp'),
	hpf: [freq('Freq', 200)],
	hpq: [{ label: 'Q', min: 0, max: 30, def: 1 }],
	...envelope('hp'),
	bpf: [freq('Freq', 1000)],
	bpq: [{ label: 'Q', min: 0.1, max: 30, def: 1 }],
	...envelope('bp'),
	ftype: [text('Slope')],
	vowel: [text('Vowel')],
	// The other audio FX, in superdough's order.
	coarse: [whole('Coarse', 1, 32, 1)],
	crush: [{ label: 'Bits', min: 1, max: 16, def: 16 }],
	shape: [unit('Amount', 0)],
	shapevol: [unit('Volume', 1)],
	dist: [{ label: 'Drive', min: 0, max: 10, def: 0 }],
	distvol: [unit('Volume', 1)],
	disttype: [text('Type')],
	tremolo: [{ label: 'Rate', min: 0, max: 16, def: 4 }],
	tremolosync: [{ label: 'Sync', min: 0, max: 16, def: 4 }],
	tremolodepth: [unit('Depth', 1)],
	tremoloskew: [unit('Skew', 0.5)],
	tremolophase: [unit('Phase', 0)],
	tremoloshape: [text('Shape')],
	compressor: [{ label: 'Threshold', min: -60, max: 0, def: -20 }],
	compressorRatio: [{ label: 'Ratio', min: 1, max: 20, def: 4 }],
	compressorKnee: [{ label: 'Knee', min: 0, max: 40, def: 10 }],
	compressorAttack: [time('Attack', 0.005, 1)],
	compressorRelease: [time('Release', 0.05, 1)],
	pan: [unit('Pan', 0.5)],
	phaser: [{ label: 'Rate', min: 0, max: 20, def: 2 }],
	phaserdepth: [unit('Depth', 0.75)],
	phasercenter: [{ label: 'Center', min: 100, max: 10000, def: 1000, log: true, step: 1 }],
	phasersweep: [{ label: 'Sweep', min: 0, max: 4000, def: 2000 }],
	postgain: [{ label: 'Postgain', min: 0, max: 2, def: 1 }],
	// The orbit's sends.
	delay: [unit('Mix', 0.3)],
	delaytime: [unit('Time', 0.25)],
	delayfeedback: [{ label: 'Feedback', min: 0, max: 0.98, def: 0.4 }],
	delaysync: [{ label: 'Sync', min: 0, max: 4, def: 0.375 }],
	room: [unit('Mix', 0.3)],
	size: [{ label: 'Size', min: 0, max: 10, def: 2 }],
	roomfade: [{ label: 'Fade', min: 0, max: 10, def: 1 }],
	roomlp: [freq('Low-pass', 10000)],
	roomdim: [freq('Dim', 8000)],
	ir: [text('IR')],
	djf: [unit('Filter', 0.5)],
	duck: [text('Orbits')],
	duckdepth: [unit('Depth', 1)],
	duckattack: [unit('Attack', 0.1)],
	duckonset: [unit('Onset', 0)],
	orbit: [whole('Orbit', 1, 16, 1)],
	midi: [text('Port')],
	midichan: [whole('Channel', 1, 16, 1)],
	// The Source's numbers.
	n: [whole('n', 0, 24, 0)],
	octave: [whole('octave', 0, 24, 0)],
	// The pattern FX.
	fast: [factor('Factor', 0.25)],
	slow: [factor('Factor', 0.25)],
	hurry: [factor('Factor', 0.25)],
	ply: [{ label: 'Factor', min: 1, max: 8, def: 2 }],
	iter: [whole('Steps', 1, 16, 4)],
	iterBack: [whole('Steps', 1, 16, 4)],
	juxBy: [unit('Width', 0.5)],
	struct: [text('Struct')],
	mask: [text('Mask')],
	euclid: [pulses, steps],
	euclidRot: [pulses, steps, whole('Rotate', 0, 16, 0)],
	euclidLegato: [pulses, steps],
	degradeBy: [unit('Amount', 0.3)],
	undegradeBy: [unit('Amount', 0.3)],
	sometimesBy: [unit('Amount', 0.5)],
	someCyclesBy: [unit('Amount', 0.5)],
	swingBy: [{ label: 'Amount', min: 0, max: 0.5, def: 1 / 6 }, whole('Div', 1, 16, 4)],
	swing: [whole('Div', 1, 16, 4)],
	echo: [whole('Count', 1, 16, 3), unit('Time', 0.2), unit('Feedback', 0.5)],
	stut: [whole('Count', 1, 16, 3), unit('Feedback', 0.5), unit('Time', 0.125)],
	off: [unit('Time', 0.25)],
	rib: [whole('Offset', 0, 64, 0), whole('Cycles', 1, 16, 1)],
	ribbon: [whole('Offset', 0, 64, 0), whole('Cycles', 1, 16, 1)],
	early: [unit('Time', 0.25)],
	late: [unit('Time', 0.25)],
	segment: [whole('Steps', 1, 32, 8)],
	linger: [unit('Amount', 0.25)],
	chop: [pieces],
	striate: [pieces],
	chunk: [whole('Pieces', 1, 16, 4)],
	every: [cycles],
	firstOf: [cycles],
	lastOf: [cycles],
	inside: [factor('Factor', 1)],
	outside: [factor('Factor', 1)],
	pressBy: [unit('Amount', 0.5)],
	shuffle: [whole('Pieces', 1, 16, 4)],
	scramble: [whole('Pieces', 1, 16, 4)],
};

/** `between 0 and 1`, `between 1 (for drastic ...) to 16`, `from 0 to 1`, `(0 to 1)`, `(0-127)`. */
const BETWEEN = /(?:between|from|\()\s*(-?\d*\.?\d+)\s*(?:\([^)]*\)\s*)?(?:and|to|-)\s*(-?\d*\.?\d+)/i;
const HERTZ = /\bhz\b|hertz|frequency|cutoff/i;
const SECONDS = /\bseconds?\b/i;
const WHOLE = /number of|how many|\btimes\b|\bsteps\b|\bpulses\b|\bsegments\b|\bindex\b/i;

/** The reference gives the range in words (`between 0 and 1`): what `+ Add effect` asks of a control it offers. */
export function saysRange(param: Pick<SignatureParam, 'description'>): boolean {
	return BETWEEN.test(param.description);
}

/** What the reference's words say of an argument's range, when they say anything we can read. */
export function rangeFromDoc(param: Pick<SignatureParam, 'name' | 'description'>): Omit<ParamSpec, 'label' | 'def'> | undefined {
	const words = `${param.name} ${param.description}`;
	const between = BETWEEN.exec(param.description);
	const log = HERTZ.test(words);
	const step = WHOLE.test(words) ? { step: 1 } : {};
	if (between) {
		const min = Number(between[1]);
		const max = Number(between[2]);
		if (!(max > min)) return undefined;
		// A log knob cannot start at 0: the audible range starts at 20 Hz.
		return log && max >= 1000 ? { min: Math.max(20, min), max, log: true, step: 1 } : { min, max, ...step };
	}
	if (log) return { min: 20, max: 20000, log: true, step: 1 };
	if (SECONDS.test(words)) return { min: 0, max: 2 };
	return Object.keys(step).length ? { min: 0, max: 16, ...step } : undefined;
}

/** A range that holds `value`: 0 to 1, or to twice the value, as a number nobody described. */
function rangeAround(value: number | undefined): Omit<ParamSpec, 'label' | 'def'> {
	const v = value ?? 0;
	return { min: Math.min(0, v), max: Math.max(1, Math.abs(v) * 2) };
}

/**
 * The spec of argument `index` of a call: the table's, else one from the reference's declaration of it, else one
 * around the value written. An argument the reference types without `number` (a name, mini-notation, an object), and
 * an undeclared one that is not a plain number, is text.
 */
export function argSpec(call: string, index: number, declared: SignatureParam | undefined, value: number | undefined): ParamSpec {
	const known = KNOWN[call]?.[index];
	if (known) return known;
	const label = declared?.name || `arg ${index + 1}`;
	if (declared?.type ? !/\bnumber\b/.test(declared.type) : value === undefined) return text(label);
	const range = (declared && rangeFromDoc(declared)) ?? rangeAround(value);
	const def = value ?? range.min;
	return { ...range, label, min: Math.min(range.min, def), max: Math.max(range.max, def), def };
}
