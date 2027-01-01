// What a knob of the Rack turns between. First the table of the calls we know (KNOWN: superdough's controls, the pattern
// FX, the Source numbers), by the name the Rack writes and by argument; then what upstream's reference says of an
// argument ("between 0 and 1", "in Hz"); then a range around the value the code writes. So a function upstream adds
// later gets a knob that turns without a line here.
//
// To change the behavior, add a case to ranges.test.ts first.
import type { ParamSpec, SignatureParam } from './types.ts';
import { VOWELS } from './vowels.ts';
import { operatorKnobs } from './operators.ts';
import { WARP_MODES } from './warp.ts';

const time = (label: string, def: number, max = 2): ParamSpec => ({ label, min: 0, max, def, unit: 's' });
const unit = (label: string, def: number): ParamSpec => ({ label, min: 0, max: 1, def });
const freq = (label: string, def: number): ParamSpec => ({ label, min: 20, max: 20000, def, log: true, step: 1, unit: 'Hz' });
const whole = (label: string, min: number, max: number, def: number): ParamSpec => ({ label, min, max, def, step: 1 });
const factor = (label: string, min: number): ParamSpec => ({ label, min, max: 16, def: 2 });
export const text = (label: string): ParamSpec => ({ label, min: 0, max: 1, def: 0, text: true });

/** A name out of a list: a menu on the card, upstream's default first. */
const choice = (label: string, options: readonly string[]): ParamSpec => ({ ...text(label), options });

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

/** superdough's LFO shapes by name (helpers.mjs, `getModulationShapeInput`). */
export const LFO_SHAPE_NAMES = ['tri', 'sine', 'ramp', 'saw', 'square'] as const;
/** The LFO of a filter's cutoff, a wavetable's position or its warp. */
const mover = (prefix: string, depth: number, offset = 0): Record<string, ParamSpec[]> => ({
	[`${prefix}rate`]: [{ label: 'LFO rate', min: 0, max: 20, def: 1, unit: 'Hz' }],
	[`${prefix}depth`]: [{ label: 'LFO depth', min: 0, max: depth, def: depth > 1 ? 1 : 0.5 }],
	[`${prefix}sync`]: [{ label: 'LFO sync', min: 0, max: 16, def: 1 }],
	[`${prefix}shape`]: [choice('LFO shape', LFO_SHAPE_NAMES)],
	[`${prefix}skew`]: [unit('LFO skew', 0.5)],
	[`${prefix}dc`]: [{ label: 'LFO offset', min: -1, max: 1, def: offset }],
});
const distortion = (def: number): ParamSpec[] => [{ label: 'Drive', min: 0, max: 10, def }, unit('Volume', 1)];

/**
 * The calls we know, by argument. The controls are superdough 1.3.0's (the names of @strudel/core 1.2.6's
 * `registerControl` calls in controls.mjs), the pattern FX @strudel/core's.
 */
const KNOWN_CALLS: Readonly<Record<string, readonly ParamSpec[]>> = {
	// The Amp Envelope.
	attack: [time('Attack', 0.001)],
	decay: [time('Decay', 0.1)],
	sustain: [unit('Sustain', 1)],
	release: [time('Release', 0.01, 4)],
	gain: [{ label: 'Gain', min: 0, max: 2, def: 1 }],
	velocity: [unit('Velocity', 1)],
	// Of a sample only, in seconds.
	nudge: [{ label: 'Nudge', min: -0.1, max: 0.1, def: 0, step: 0.001, unit: 's' }],
	when: [text('Pattern')],
	pick: [text('Patterns')],
	adsr: [text('A:D:S:R')],
	ad: [text('A:D')],
	ds: [text('D:S')],
	ar: [text('A:R')],
	// ZzFX, by zzfx_fork.mjs. A jump is in Hz.
	slide: [{ label: 'Slide', min: -5, max: 5, def: 0 }],
	deltaSlide: [{ label: 'Slide bend', min: -20, max: 20, def: 0 }],
	pitchJump: [{ label: 'Jump', min: -1000, max: 1000, def: 0, unit: 'Hz' }],
	pitchJumpTime: [time('Jump time', 0, 1)],
	curve: [{ label: 'Curve', min: 0, max: 3, def: 1 }],
	zrand: [unit('Random', 0)],
	znoise: [unit('Noise', 0)],
	zmod: [{ label: 'Mod', min: 0, max: 50, def: 0 }],
	zcrush: [unit('Crush', 0)],
	zdelay: [unit('Echo', 0)],
	// FM, Unison and the Pitch Envelope at the source, with superdough's defaults.
	fmi: [{ label: 'Index', min: 0, max: 16, def: 0 }],
	fmh: [{ label: 'Ratio', min: 0.25, max: 16, def: 1 }],
	fmwave: [choice('Wave', ['sine', 'triangle', 'sawtooth', 'square', 'white', 'pink', 'brown'])],
	fmenv: [choice('Env', ['exp', 'lin'])],
	fmattack: [time('Attack', 0.001)],
	fmdecay: [time('Decay', 0.001)],
	fmsustain: [unit('Sustain', 1)],
	fmrelease: [time('Release', 0.01)],
	detune: [unit('Detune', 0.18)],
	unison: [whole('Voices', 1, 16, 5)],
	spread: [unit('Spread', 0.6)],
	penv: [{ label: 'Semitones', min: -48, max: 48, def: 1, unit: 'st' }],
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
	duration: [time('Length', 0.25, 8)],
	unit: [choice('Unit', ['r', 'c', 's'])],
	stretch: [{ label: 'Pitch', min: 0.25, max: 4, def: 1 }],
	transient: [{ label: 'Hit', min: -1, max: 1, def: 0 }],
	transsustain: [{ label: 'Tail', min: -1, max: 1, def: 0 }],
	// The synths' own controls.
	pw: [unit('Width', 0.5)],
	pwrate: [{ label: 'Rate', min: 0, max: 20, def: 1, unit: 'Hz' }],
	pwsweep: [unit('Sweep', 0.3)],
	vib: [{ label: 'Rate', min: 0, max: 16, def: 5, unit: 'Hz' }],
	vibmod: [{ label: 'Depth', min: 0, max: 12, def: 0.5, unit: 'st' }],
	noise: [unit('Amount', 0.3)],
	density: [unit('Density', 0.03)],
	partials: [text('Levels')],
	phases: [text('Phases')],
	byteBeatExpression: [text('Formula')],
	byteBeatStartTime: [whole('Start', 0, 65536, 0)],
	wt: [unit('Position', 0)],
	wtenv: [unit('Env', 0)],
	...mover('wt', 1),
	wtattack: [time('Attack', 0)],
	wtdecay: [time('Decay', 0.5)],
	wtsustain: [unit('Sustain', 0)],
	wtrelease: [time('Release', 0.1)],
	wtphaserand: [unit('Phase rand', 0)],
	warp: [unit('Amount', 0)],
	warpmode: [choice('Mode', WARP_MODES)],
	warpenv: [unit('Env', 0)],
	...mover('warp', 1),
	warpattack: [time('Attack', 0)],
	warpdecay: [time('Decay', 0.5)],
	warpsustain: [unit('Sustain', 0)],
	warprelease: [time('Release', 0.1)],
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
	...mover('lp', 8, -0.5),
	...mover('hp', 8, -0.5),
	...mover('bp', 8, -0.5),
	lpdepthfrequency: [{ label: 'LFO Hz', min: 0, max: 8000, def: 1000, step: 1, unit: 'Hz' }],
	hpdepthfrequency: [{ label: 'LFO Hz', min: 0, max: 8000, def: 1000, step: 1, unit: 'Hz' }],
	bpdepthfrequency: [{ label: 'LFO Hz', min: 0, max: 8000, def: 1000, step: 1, unit: 'Hz' }],
	ftype: [choice('Slope', ['12db', '24db', 'ladder'])],
	drive: [{ label: 'Drive', min: 0, max: 5, def: 0.69 }],
	fanchor: [unit('Env center', 0.5)],
	vowel: [choice('Vowel', VOWELS)],
	// The other audio FX, in superdough's order.
	coarse: [whole('Coarse', 1, 32, 1)],
	crush: [{ label: 'Bits', min: 1, max: 16, def: 16 }],
	shape: [unit('Amount', 0)],
	shapevol: [unit('Volume', 1)],
	dist: [{ label: 'Drive', min: 0, max: 10, def: 0 }],
	distvol: [unit('Volume', 1)],
	disttype: [text('Type')],
	soft: distortion(1),
	hard: distortion(1),
	cubic: distortion(1),
	diode: distortion(1),
	asym: distortion(1),
	fold: distortion(1),
	sinefold: distortion(1),
	chebyshev: distortion(1),
	tremolo: [{ label: 'Rate', min: 0, max: 16, def: 4, unit: 'Hz' }],
	tremolosync: [{ label: 'Sync', min: 0, max: 16, def: 4 }],
	tremolodepth: [unit('Depth', 1)],
	tremoloskew: [unit('Skew', 0.5)],
	tremolophase: [unit('Phase', 0)],
	tremoloshape: [choice('Shape', LFO_SHAPE_NAMES)],
	compressor: [{ label: 'Threshold', min: -60, max: 0, def: -20, unit: 'dB' }],
	compressorRatio: [{ label: 'Ratio', min: 1, max: 20, def: 4 }],
	compressorKnee: [{ label: 'Knee', min: 0, max: 40, def: 10, unit: 'dB' }],
	compressorAttack: [time('Attack', 0.005, 1)],
	compressorRelease: [time('Release', 0.05, 1)],
	pan: [unit('Pan', 0.5)],
	phaser: [{ label: 'Rate', min: 0, max: 20, def: 2, unit: 'Hz' }],
	phaserdepth: [unit('Depth', 0.75)],
	phasercenter: [{ label: 'Center', min: 100, max: 10000, def: 1000, log: true, step: 1, unit: 'Hz' }],
	phasersweep: [{ label: 'Sweep', min: 0, max: 4000, def: 2000 }],
	postgain: [{ label: 'Postgain', min: 0, max: 2, def: 1 }],
	// The orbit's sends.
	delay: [unit('Mix', 0.3)],
	delaytime: [time('Time', 0.25, 1)],
	delayfeedback: [{ label: 'Feedback', min: 0, max: 0.98, def: 0.4 }],
	delaysync: [{ label: 'Sync', min: 0, max: 4, def: 0.375 }],
	room: [unit('Mix', 0.3)],
	size: [{ label: 'Size', min: 0, max: 10, def: 2 }],
	roomfade: [{ label: 'Fade', min: 0, max: 10, def: 1, unit: 's' }],
	roomlp: [freq('Low-pass', 10000)],
	roomdim: [freq('Dim', 8000)],
	ir: [text('IR')],
	irspeed: [{ label: 'IR speed', min: 0.1, max: 4, def: 1 }],
	irbegin: [unit('IR begin', 0)],
	FXrelease: [time('Release', 0.1, 8)],
	bus: [whole('Bus', 1, 16, 1)],
	busgain: [{ label: 'Level', min: 0, max: 2, def: 1 }],
	dry: [unit('Dry', 1)],
	channels: [text('Channels')],
	djf: [unit('Filter', 0.5)],
	duck: [text('Orbits')],
	duckdepth: [unit('Depth', 1)],
	duckattack: [time('Attack', 0.1, 1)],
	duckonset: [time('Onset', 0, 1)],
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
	transpose: [whole('Semitones', -24, 24, 12)],
	scaleTranspose: [whole('Steps', -14, 14, 2)],
	slice: [pieces, text('Order')],
	splice: [pieces, text('Order')],
	loopAt: [cycles],
	euclidLegatoRot: [pulses, steps, whole('Rotate', 0, 16, 0)],
	euclidish: [pulses, steps, unit('Groove', 0.5)],
	compress: [unit('Begin', 0.25), unit('End', 0.75)],
	zoom: [unit('Begin', 0.25), unit('End', 0.75)],
	focus: [unit('Begin', 0.25), unit('End', 0.75)],
	fastGap: [factor('Factor', 1)],
	range: [{ label: 'Low', min: -24, max: 127, def: 0 }, { label: 'High', min: -24, max: 127, def: 12 }],
	repeatCycles: [cycles],
	pace: [whole('Steps', 1, 32, 8)],
	seed: [whole('Seed', 0, 64, 1)],
};

/** Those, and the controls of the FM operators, which are the ones of the first with a number. */
export const KNOWN: Readonly<Record<string, readonly ParamSpec[]>> = { ...KNOWN_CALLS, ...operatorKnobs(KNOWN_CALLS) };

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
	if (declared?.range) return { label: declared.name, ...declared.range };
	const label = declared?.name || (index ? `arg ${index + 1}` : 'Value');
	if (declared?.type ? !/\bnumber\b/.test(declared.type) : value === undefined) return text(label);
	const range = (declared && rangeFromDoc(declared)) ?? rangeAround(value);
	const def = value ?? range.min;
	return { ...range, label, min: Math.min(range.min, def), max: Math.max(range.max, def), def };
}
