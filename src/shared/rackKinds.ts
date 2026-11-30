// What the Rack knows of each call: the device groups with their knobs in superdough's order, the calls of the Source,
// the pattern FX and what `+ Add effect` writes. The data of rack.ts, which reads a part with it.
import type { RackSection } from './rack.ts';

export interface ParamSpec {
	label: string;
	min: number;
	max: number;
	def: number;
	log?: boolean;
	step?: number;
	text?: boolean;
}

export interface Group {
	kind: string;
	title: string;
	section: RackSection;
	order: number;
	/** By the name the Rack writes. */
	params: Record<string, ParamSpec>;
	aliases?: Record<string, string>;
	/** The calls `+ Add effect` appends. */
	add?: string;
}

const time = (label: string, def: number, max = 2): ParamSpec => ({ label, min: 0, max, def });
const unit = (label: string, def: number): ParamSpec => ({ label, min: 0, max: 1, def });
const freq = (label: string, def: number): ParamSpec => ({ label, min: 20, max: 20000, def, log: true, step: 1 });
export const text = (label: string): ParamSpec => ({ label, min: 0, max: 1, def: 0, text: true });

/**
 * The audio FX in superdough 1.3.0's order (superdough.mjs, the loop over `FX`): gain, lowpass, highpass, bandpass,
 * vowel, coarse, crush, shape, distort, tremolo, compressor, pan, phaser, postgain; then the orbit's delay, reverb,
 * DJ filter and ducking. The names and aliases are @strudel/core 1.2.6's `registerControl` calls in controls.mjs.
 */
export const GROUPS: Group[] = [
	{
		kind: 'amp',
		title: 'Amp Envelope',
		section: 'source',
		order: 1,
		params: { attack: time('Attack', 0.001), decay: time('Decay', 0.1), sustain: unit('Sustain', 1), release: time('Release', 0.01, 4), gain: { label: 'Gain', min: 0, max: 2, def: 1 }, velocity: unit('Velocity', 1) },
		aliases: { att: 'attack', dec: 'decay', sus: 'sustain', rel: 'release', vel: 'velocity' },
		add: '.attack(.01).release(.2)',
	},
	{
		kind: 'lowpass',
		title: 'Low-pass',
		section: 'audio',
		order: 10,
		params: { lpf: freq('Freq', 1000), lpq: { label: 'Q', min: 0, max: 30, def: 1 }, lpenv: { label: 'Env', min: -8, max: 8, def: 0 }, lpattack: time('Attack', 0.005), lpdecay: time('Decay', 0.14), lpsustain: unit('Sustain', 0), lprelease: time('Release', 0.1) },
		aliases: { cutoff: 'lpf', ctf: 'lpf', lp: 'lpf', resonance: 'lpq', lpe: 'lpenv', lpa: 'lpattack', lpd: 'lpdecay', lps: 'lpsustain', lpr: 'lprelease' },
		add: '.lpf(1200).lpq(2)',
	},
	{
		kind: 'highpass',
		title: 'High-pass',
		section: 'audio',
		order: 11,
		params: { hpf: freq('Freq', 200), hpq: { label: 'Q', min: 0, max: 30, def: 1 }, hpenv: { label: 'Env', min: -8, max: 8, def: 0 }, hpattack: time('Attack', 0.005), hpdecay: time('Decay', 0.14), hpsustain: unit('Sustain', 0), hprelease: time('Release', 0.1) },
		aliases: { hcutoff: 'hpf', hp: 'hpf', hresonance: 'hpq', hpe: 'hpenv', hpa: 'hpattack', hpd: 'hpdecay', hps: 'hpsustain', hpr: 'hprelease' },
		add: '.hpf(150).hpq(1)',
	},
	{
		kind: 'bandpass',
		title: 'Band-pass',
		section: 'audio',
		order: 12,
		params: { bpf: freq('Freq', 1000), bpq: { label: 'Q', min: 0.1, max: 30, def: 1 }, bpenv: { label: 'Env', min: -8, max: 8, def: 0 }, bpattack: time('Attack', 0.005), bpdecay: time('Decay', 0.14), bpsustain: unit('Sustain', 0), bprelease: time('Release', 0.1) },
		aliases: { bandf: 'bpf', bp: 'bpf', bandq: 'bpq', bpe: 'bpenv', bpa: 'bpattack', bpd: 'bpdecay', bps: 'bpsustain', bpr: 'bprelease' },
		add: '.bpf(1000).bpq(2)',
	},
	{ kind: 'ftype', title: 'Slope', section: 'audio', order: 13, params: { ftype: text('Slope') }, add: ".ftype('24db')" },
	{ kind: 'vowel', title: 'Vowel', section: 'audio', order: 14, params: { vowel: text('Vowel') }, add: '.vowel("a")' },
	{ kind: 'coarse', title: 'Coarse', section: 'audio', order: 15, params: { coarse: { label: 'Coarse', min: 1, max: 32, def: 1, step: 1 } }, add: '.coarse(4)' },
	{ kind: 'crush', title: 'Crush', section: 'audio', order: 16, params: { crush: { label: 'Bits', min: 1, max: 16, def: 16 } }, add: '.crush(6)' },
	{ kind: 'shape', title: 'Shape', section: 'audio', order: 17, params: { shape: unit('Amount', 0), shapevol: unit('Volume', 1) }, aliases: { sh: 'shape' }, add: '.shape(.4)' },
	{
		kind: 'distort',
		title: 'Distort',
		section: 'audio',
		order: 18,
		params: { dist: { label: 'Drive', min: 0, max: 10, def: 0 }, distvol: unit('Volume', 1), disttype: text('Type') },
		aliases: { distort: 'dist', distortvol: 'distvol', distorttype: 'disttype' },
		add: '.dist(2).distvol(.4)',
	},
	{
		kind: 'tremolo',
		title: 'Tremolo',
		section: 'audio',
		order: 19,
		params: { tremolo: { label: 'Rate', min: 0, max: 16, def: 4 }, tremolosync: { label: 'Sync', min: 0, max: 16, def: 4 }, tremolodepth: unit('Depth', 1), tremoloskew: unit('Skew', 0.5), tremolophase: unit('Phase', 0), tremoloshape: text('Shape') },
		aliases: { trem: 'tremolo', tremdepth: 'tremolodepth', tremskew: 'tremoloskew', tremphase: 'tremolophase', tremshape: 'tremoloshape' },
		add: '.tremolo(4).tremolodepth(.5)',
	},
	{
		kind: 'compressor',
		title: 'Compressor',
		section: 'audio',
		order: 20,
		params: { compressor: { label: 'Threshold', min: -60, max: 0, def: -20 }, compressorRatio: { label: 'Ratio', min: 1, max: 20, def: 4 }, compressorKnee: { label: 'Knee', min: 0, max: 40, def: 10 }, compressorAttack: time('Attack', 0.005, 1), compressorRelease: time('Release', 0.05, 1) },
		add: '.compressor(-20).compressorRatio(4)',
	},
	{ kind: 'pan', title: 'Pan', section: 'audio', order: 21, params: { pan: unit('Pan', 0.5) }, add: '.pan(.5)' },
	{
		kind: 'phaser',
		title: 'Phaser',
		section: 'audio',
		order: 22,
		params: { phaser: { label: 'Rate', min: 0, max: 20, def: 2 }, phaserdepth: unit('Depth', 0.75), phasercenter: { label: 'Center', min: 100, max: 10000, def: 1000, log: true, step: 1 }, phasersweep: { label: 'Sweep', min: 0, max: 4000, def: 2000 } },
		aliases: { phaserrate: 'phaser', ph: 'phaser', phd: 'phaserdepth', phasdp: 'phaserdepth', phc: 'phasercenter', phs: 'phasersweep' },
		add: '.phaser(2).phaserdepth(.5)',
	},
	{ kind: 'postgain', title: 'Postgain', section: 'audio', order: 23, params: { postgain: { label: 'Postgain', min: 0, max: 2, def: 1 } }, add: '.postgain(1)' },
	{
		kind: 'delay',
		title: 'Delay',
		section: 'send',
		order: 30,
		params: { delay: unit('Mix', 0.3), delaytime: unit('Time', 0.25), delayfeedback: { label: 'Feedback', min: 0, max: 0.98, def: 0.4 }, delaysync: { label: 'Sync', min: 0, max: 4, def: 0.375 } },
		aliases: { delayt: 'delaytime', dt: 'delaytime', delayfb: 'delayfeedback', dfb: 'delayfeedback' },
		add: '.delay(.3).delaytime(.25).delayfeedback(.4)',
	},
	{
		kind: 'room',
		title: 'Reverb',
		section: 'send',
		order: 31,
		params: { room: unit('Mix', 0.3), size: { label: 'Size', min: 0, max: 10, def: 2 }, roomfade: { label: 'Fade', min: 0, max: 10, def: 1 }, roomlp: freq('Low-pass', 10000), roomdim: freq('Dim', 8000), ir: text('IR') },
		aliases: { roomsize: 'size', sz: 'size', rsize: 'size', rfade: 'roomfade', rlp: 'roomlp', rdim: 'roomdim', iresponse: 'ir' },
		add: '.room(.3).size(2)',
	},
	{ kind: 'djf', title: 'DJ filter', section: 'send', order: 32, params: { djf: unit('Filter', 0.5) }, add: '.djf(.5)' },
	{ kind: 'duck', title: 'Duck', section: 'send', order: 33, params: { duck: text('Orbits'), duckdepth: unit('Depth', 1), duckattack: unit('Attack', 0.1), duckonset: unit('Onset', 0) }, aliases: { duckorbit: 'duck', duckatt: 'duckattack', duckons: 'duckonset' } },
	{ kind: 'orbit', title: 'Orbit', section: 'send', order: 34, params: { orbit: { label: 'Orbit', min: 1, max: 16, def: 1, step: 1 } }, aliases: { o: 'orbit' } },
];

export const BY_CALL = new Map<string, { group: Group; param: string }>();
for (const group of GROUPS) {
	for (const param of Object.keys(group.params)) BY_CALL.set(param, { group, param });
	for (const [alias, param] of Object.entries(group.aliases ?? {})) BY_CALL.set(alias, { group, param });
}

/** Calls of the Source section, a card each: the sound and the notes. */
export const SOURCE = new Set(['s', 'sound', 'n', 'note', 'bank', 'freq', 'scale', 'voicing', 'chord', 'dict', 'mode', 'octave', 'arp']);
export const SOURCE_TEXT = new Set(['s', 'sound', 'note', 'bank', 'scale', 'voicing', 'chord', 'dict', 'mode', 'arp']);

/** Calls that change what plays and when: their order in the code matters, so their cards can be moved. */
export const PATTERN_FX: Record<string, ParamSpec[]> = {
	fast: [{ label: 'Factor', min: 0.25, max: 16, def: 2 }],
	slow: [{ label: 'Factor', min: 0.25, max: 16, def: 2 }],
	hurry: [{ label: 'Factor', min: 0.25, max: 16, def: 2 }],
	ply: [{ label: 'Factor', min: 1, max: 8, def: 2 }],
	rev: [],
	palindrome: [],
	iter: [{ label: 'Steps', min: 1, max: 16, def: 4, step: 1 }],
	iterBack: [{ label: 'Steps', min: 1, max: 16, def: 4, step: 1 }],
	jux: [],
	juxBy: [unit('Width', 0.5)],
	struct: [text('Struct')],
	mask: [text('Mask')],
	euclid: [{ label: 'Pulses', min: 0, max: 16, def: 3, step: 1 }, { label: 'Steps', min: 1, max: 16, def: 8, step: 1 }],
	euclidRot: [{ label: 'Pulses', min: 0, max: 16, def: 3, step: 1 }, { label: 'Steps', min: 1, max: 16, def: 8, step: 1 }, { label: 'Rotate', min: 0, max: 16, def: 0, step: 1 }],
	euclidLegato: [{ label: 'Pulses', min: 0, max: 16, def: 3, step: 1 }, { label: 'Steps', min: 1, max: 16, def: 8, step: 1 }],
	degrade: [],
	degradeBy: [unit('Amount', 0.3)],
	undegradeBy: [unit('Amount', 0.3)],
	sometimesBy: [unit('Amount', 0.5)],
	someCyclesBy: [unit('Amount', 0.5)],
	sometimes: [],
	often: [],
	rarely: [],
	almostNever: [],
	almostAlways: [],
	swingBy: [{ label: 'Amount', min: 0, max: 0.5, def: 1 / 6 }, { label: 'Div', min: 1, max: 16, def: 4, step: 1 }],
	swing: [{ label: 'Div', min: 1, max: 16, def: 4, step: 1 }],
	echo: [{ label: 'Count', min: 1, max: 16, def: 3, step: 1 }, unit('Time', 0.2), unit('Feedback', 0.5)],
	stut: [{ label: 'Count', min: 1, max: 16, def: 3, step: 1 }, unit('Feedback', 0.5), unit('Time', 0.125)],
	off: [unit('Time', 0.25)],
	rib: [{ label: 'Offset', min: 0, max: 64, def: 0, step: 1 }, { label: 'Cycles', min: 1, max: 16, def: 1, step: 1 }],
	ribbon: [{ label: 'Offset', min: 0, max: 64, def: 0, step: 1 }, { label: 'Cycles', min: 1, max: 16, def: 1, step: 1 }],
	early: [unit('Time', 0.25)],
	late: [unit('Time', 0.25)],
	segment: [{ label: 'Steps', min: 1, max: 32, def: 8, step: 1 }],
	linger: [unit('Amount', 0.25)],
	chop: [{ label: 'Pieces', min: 1, max: 64, def: 4, step: 1 }],
	striate: [{ label: 'Pieces', min: 1, max: 64, def: 4, step: 1 }],
	chunk: [{ label: 'Pieces', min: 1, max: 16, def: 4, step: 1 }],
	every: [{ label: 'Cycles', min: 1, max: 16, def: 4, step: 1 }],
	firstOf: [{ label: 'Cycles', min: 1, max: 16, def: 4, step: 1 }],
	lastOf: [{ label: 'Cycles', min: 1, max: 16, def: 4, step: 1 }],
	superimpose: [],
	layer: [],
	inside: [{ label: 'Factor', min: 1, max: 16, def: 2 }],
	outside: [{ label: 'Factor', min: 1, max: 16, def: 2 }],
	press: [],
	pressBy: [unit('Amount', 0.5)],
	shuffle: [{ label: 'Pieces', min: 1, max: 16, def: 4, step: 1 }],
	scramble: [{ label: 'Pieces', min: 1, max: 16, def: 4, step: 1 }],
};

/** What `+ Add effect` writes for a pattern FX. */
export const PATTERN_ADD: Record<string, string> = {
	fast: '.fast(2)',
	slow: '.slow(2)',
	ply: '.ply(2)',
	rev: '.rev()',
	jux: '.jux(rev)',
	degradeBy: '.degradeBy(.3)',
	swingBy: '.swingBy(1/6, 4)',
	echo: '.echo(3, 1/8, .5)',
	off: '.off(1/8, x => x.add(note(12)))',
	euclid: '.euclid(3, 8)',
	rib: '.rib(0, 1)',
	iter: '.iter(4)',
	palindrome: '.palindrome()',
};
