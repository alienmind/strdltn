// The small devices of superdough's synths, a card each: pulse width, vibrato, noise, the crackle's density, the
// harmonics of a wave, and byte beats.
import type { RackComponentSpec } from '../types.ts';

export const pw: RackComponentSpec = {
	method: 'pw',
	cards: [
		{ kind: 'pw', title: 'Pulse Width', summary: 'Pulse Width: how long the pulse stays up (pw), swept by an LFO (pwrate, pwsweep).', section: 'source', order: 3, calls: ['pw', 'pwrate', 'pwsweep'], add: '.pw(.5).pwrate(1).pwsweep(.3)' },
	],
};

export const vib: RackComponentSpec = {
	method: 'vib',
	cards: [
		{ kind: 'vib', title: 'Vibrato', summary: 'Vibrato: moves the pitch up and down, so many times a second (vib), by so many semitones (vibmod).', section: 'source', order: 3, calls: ['vib', 'vibmod'], aliases: { vibrato: 'vib', v: 'vib', vmod: 'vibmod' }, add: '.vib(5).vibmod(.5)' },
	],
};

export const noise: RackComponentSpec = {
	method: 'noise',
	cards: [
		{ kind: 'noise', title: 'Noise', summary: 'Noise: how much pink noise is mixed into the synth.', section: 'source', order: 3, calls: ['noise'], add: '.noise(.3)' },
		{ kind: 'density', title: 'Crackle', summary: 'Crackle: how many clicks the "crackle" sound has.', section: 'source', order: 3, calls: ['density'], add: '.density(.1)' },
	],
};

export const partials: RackComponentSpec = {
	method: 'partials',
	cards: [
		{ kind: 'partials', title: 'Harmonics', summary: 'Harmonics: the level (partials) and the phase (phases) of each harmonic of the wave.', section: 'source', order: 3, calls: ['partials', 'phases'], add: '.partials([1, .5, .3, .2, .1, .1, 0, 0])', shown: 1 },
	],
};

export const zzfx: RackComponentSpec = {
	method: 'zzfx',
	cards: [
		{
			kind: 'zzfx',
			title: 'ZzFX',
			summary: 'ZzFX: the game sounds of zzfx and z_sine..z_noise; their pitch slides and jumps, their noise, crush and echo.',
			section: 'source',
			order: 3,
			calls: ['slide', 'deltaSlide', 'pitchJump', 'pitchJumpTime', 'curve', 'zrand', 'znoise', 'zmod', 'zcrush', 'zdelay'],
			add: '.slide(1)',
			shown: 1,
		},
	],
};

export const bytebeat: RackComponentSpec = {
	method: 'byteBeatExpression',
	cards: [
		{ kind: 'byteBeatExpression', title: 'Byte Beat', summary: 'Byte Beat: a formula of the time t whose low byte is the sound, for the "bytebeat" sound.', section: 'source', order: 3, calls: ['byteBeatExpression', 'byteBeatStartTime'], aliases: { bbexpr: 'byteBeatExpression', bbst: 'byteBeatStartTime' }, add: ".byteBeatExpression('t*(t>>11&t>>8&123&t>>3)')" },
	],
};
