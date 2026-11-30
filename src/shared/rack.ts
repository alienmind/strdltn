// The Rack of the Devices view (UX-7): the calls of one part, grouped into device cards and laid out left to right as
// the sound goes through them. Pattern FX first, in the order of the code, since they change what plays and their
// order matters; then the Source (the sound and the notes); then the Audio FX in superdough's own order, which is
// fixed whatever order the code writes them in; then the sends of the orbit. Each card is one or more calls of the
// part's spine (`a.b().c()`): `.delay(.4).delaytime(.375).delayfeedback(.45)` is one Delay card with three knobs.
//
// Every write is plain Strudel that plays on strudel.cc: a knob writes the number, Pin writes `slider(...)`, bypass
// wraps the card's calls in a block comment `/* .dist(2).distvol(.3) */` (and the Rack reads such a comment back as a
// bypassed card), a reorder moves the pattern calls, Add effect appends calls. See "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to rack.test.ts first.
import { type Comment, parse } from 'acorn';
import { chainStatements, type Edits, expressionOf, type MixerModel, numberOf, readChains } from './chains.ts';
import type { FilterBand, FilterSlope, FilterSpec, FilterType } from './filterCurve.ts';

export type RackSection = 'pattern' | 'source' | 'audio' | 'send' | 'other';

export interface RackParam {
	/** The name the code wants when the Rack writes it: `lpq`, also when the code wrote `resonance`. */
	name: string;
	/** The call as the code writes it, when it does. */
	call?: string;
	label: string;
	/**
	 * `slider`: a `slider(...)` or a constant holding one, which moves live. `literal`: a plain number, written on
	 * mouse-up. `modulated`: a pattern or a signal, which the knob does not touch. `text`: a name (`s`, `vowel`).
	 * `missing`: the card has no such call yet; a knob turned writes it.
	 */
	kind: 'slider' | 'literal' | 'modulated' | 'text' | 'missing';
	value?: number;
	/** The argument as it is in the code. */
	text?: string;
	/** The slider's index in the model (`MixerSlider.index`). */
	slider?: number;
	min: number;
	max: number;
	def: number;
	log?: boolean;
	step?: number;
	/** Where the argument is in the code. */
	from?: number;
	to?: number;
}

export interface RackCall {
	name: string;
	/** From the `.` before the name to the closing parenthesis. Inside a comment when the card is bypassed. */
	from: number;
	to: number;
}

export interface RackCard {
	/** The kind for an audio or send card (`lowpass`); `p<n>` for the nth pattern call; `source`; `o<n>` for others. A bypassed one gets `~<n>`. */
	id: string;
	kind: string;
	title: string;
	section: RackSection;
	/** Its place in the sound: superdough's order for audio and sends, the code's for pattern FX. */
	order: number;
	bypassed: boolean;
	calls: RackCall[];
	params: RackParam[];
	/** The block comment that holds a bypassed card. */
	comment?: { from: number; to: number };
	/** Bypass, reorder and Pin are offered: not for the Source, a duck or an orbit. */
	bypassable: boolean;
}

export interface Rack {
	chain: number;
	name: string;
	label: string;
	color?: string;
	cards: RackCard[];
	/** The filter cards as one curve, when the part has a filter or a vowel. */
	filter?: FilterSpec;
	/** What `+ Add effect` offers: audio and send kinds the part does not have, then every pattern FX. */
	addable: { kind: string; title: string; section: RackSection }[];
}

// ---- the cards -------------------------------------------------------------------------

interface ParamSpec {
	label: string;
	min: number;
	max: number;
	def: number;
	log?: boolean;
	step?: number;
	text?: boolean;
}

interface Group {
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
const text = (label: string): ParamSpec => ({ label, min: 0, max: 1, def: 0, text: true });

/**
 * The audio FX in superdough 1.3.0's order (superdough.mjs, the loop over `FX`): gain, lowpass, highpass, bandpass,
 * vowel, coarse, crush, shape, distort, tremolo, compressor, pan, phaser, postgain; then the orbit's delay, reverb,
 * DJ filter and ducking. The names and aliases are @strudel/core 1.2.6's `registerControl` calls in controls.mjs.
 */
const GROUPS: Group[] = [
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

const BY_CALL = new Map<string, { group: Group; param: string }>();
for (const group of GROUPS) {
	for (const param of Object.keys(group.params)) BY_CALL.set(param, { group, param });
	for (const [alias, param] of Object.entries(group.aliases ?? {})) BY_CALL.set(alias, { group, param });
}

/** Calls of the Source card: the sound and the notes. */
const SOURCE = new Set(['s', 'sound', 'n', 'note', 'bank', 'freq', 'scale', 'voicing', 'chord', 'dict', 'mode', 'octave']);
const SOURCE_TEXT = new Set(['s', 'sound', 'note', 'bank', 'scale', 'voicing', 'chord', 'dict', 'mode']);

/** Calls that change what plays and when: their order in the code matters, so their cards can be moved. */
const PATTERN_FX: Record<string, ParamSpec[]> = {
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
const PATTERN_ADD: Record<string, string> = {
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

// ---- reading ---------------------------------------------------------------------------

// The tree is read loosely, as in chains.ts.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

const OPTIONS = { ecmaVersion: 2022, allowAwaitOutsideFunction: true, sourceType: 'script' } as const;

interface SpineItem {
	name: string;
	dot: number;
	end: number;
	args: Node[];
	/** Added to every position of `args`: calls read out of a comment were parsed from its text alone. */
	shift: number;
	comment?: number;
}

/** The calls of a spine `a.b().c()` in the order of the code, and what they hang on (`s("bd")`, `stack(...)`). */
function spineOf(source: string, expression: Node, shift = 0, comment?: number): { root: Node; items: SpineItem[] } {
	const items: SpineItem[] = [];
	let node = expression;
	while (node?.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed) {
		const dot = source.lastIndexOf('.', node.callee.property.start);
		items.push({ name: node.callee.property.name, dot: dot + shift, end: node.end + shift, args: node.arguments, shift, comment });
		node = node.callee.object;
	}
	return { root: node, items: items.reverse() };
}

/** Block comments that hold calls, `/* .dist(2).distvol(.3) *\/`, read as bypassed calls. */
function commentCalls(code: string, comment: { start: number; end: number; value: string }, index: number): SpineItem[] | undefined {
	const inner = comment.value;
	if (!/^\s*\.[A-Za-z_$][\w$]*\s*\(/.test(inner)) return undefined;
	const source = `x${inner}`;
	try {
		const program = parse(source, OPTIONS) as unknown as Node;
		const statement = program.body?.[0];
		if (program.body.length !== 1 || statement?.type !== 'ExpressionStatement') return undefined;
		const { root, items } = spineOf(source, statement.expression, comment.start + 2 - 1, index);
		return root?.type === 'Identifier' && root.name === 'x' && items.length ? items : undefined;
	} catch {
		return undefined;
	}
}

function literalNumber(node: Node): number | undefined {
	const n = numberOf(node);
	if (n !== undefined) return n;
	if (node?.type === 'Literal' && typeof node.value === 'string' && /^\s*-?(\d+\.?\d*|\.\d+)\s*$/.test(node.value)) return Number(node.value);
	return undefined;
}

function paramOf(code: string, model: MixerModel, name: string, call: string | undefined, spec: ParamSpec, arg: Node | undefined, shift: number): RackParam {
	const base: RackParam = { name, ...(call ? { call } : {}), label: spec.label, kind: 'missing', min: spec.min, max: spec.max, def: spec.def, ...(spec.log ? { log: true } : {}), ...(spec.step ? { step: spec.step } : {}) };
	if (!arg) return base;
	const from = arg.start + shift;
	const to = arg.end + shift;
	const at = { from, to, text: code.slice(from, to) };
	if (spec.text) return { ...base, ...at, kind: 'text' };
	// A slider, inline or through a constant that holds one. Not in a comment: a bypassed slider does not move anything.
	if (!shift) {
		const slider =
			arg.type === 'CallExpression' && arg.callee.type === 'Identifier' && arg.callee.name === 'slider'
				? model.sliders.find((s) => s.from === arg.arguments[0]?.start)
				: arg.type === 'Identifier'
					? model.sliders.find((s) => s.constant === arg.name)
					: undefined;
		if (slider) return { ...base, ...at, kind: 'slider', slider: slider.index, value: slider.value, min: slider.min, max: slider.max, ...(slider.step ? { step: slider.step } : {}) };
	}
	const value = literalNumber(arg);
	if (value !== undefined) return { ...base, ...at, kind: 'literal', value };
	return { ...base, ...at, kind: 'modulated' };
}

/** The numbers a modulated cutoff goes between: `sine.range(200, 2000)`, `"<400 800>"`. At most four. */
function ghostsOf(text: string | undefined): number[] {
	if (!text) return [];
	const range = /\.range\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\)/.exec(text);
	if (range) return [Number(range[1]), Number(range[2])].filter((n) => n > 0);
	const mini = /^\s*["'`]([^"'`]*)["'`]\s*$/.exec(text);
	if (mini && /^[\d.\s<>[\]~,*!@_|]+$/.test(mini[1])) return (mini[1].match(/\d+\.?\d*|\.\d+/g) ?? []).map(Number).filter((n) => n >= 20).slice(0, 4);
	return [];
}

/** The rack of part `chain`: its cards, in the order the sound goes through them. Undefined when the code does not parse. */
export function readRack(code: string, chain: number): Rack | undefined {
	const model = readChains(code);
	if ('error' in model) return undefined;
	const part = model.chains[chain];
	if (!part) return undefined;
	const comments: Comment[] = [];
	let program: Node;
	try {
		program = parse(code, { ...OPTIONS, onComment: comments }) as unknown as Node;
	} catch {
		return undefined;
	}
	const statement = chainStatements(code)[chain];
	if (!statement) return undefined;
	const expression = expressionOf(statement);
	const { root, items } = spineOf(code, expression);
	// The comments of the part: inside it, or after its last call up to the next statement.
	const next = (program.body as Node[]).find((s) => s.start >= statement.end)?.start ?? code.length;
	const bypassed: { comment: (typeof comments)[number]; items: SpineItem[] }[] = [];
	comments.forEach((comment) => {
		if (comment.type !== 'Block' || comment.start < statement.start || comment.start >= next) return;
		const found = commentCalls(code, comment, bypassed.length);
		if (found) bypassed.push({ comment, items: found });
	});

	const cards: RackCard[] = [];
	// The Source: what the spine hangs on, and the calls that pick the sound and the notes.
	const source: RackCard = { id: 'source', kind: 'source', title: 'Source', section: 'source', order: 0, bypassed: false, calls: [], params: [], bypassable: false };
	const rootName = root?.type === 'CallExpression' && root.callee.type === 'Identifier' ? (root.callee.name as string) : undefined;
	source.title = rootName === 'stack' ? `stack (${root.arguments.length})` : 'Source';
	source.params.push({ name: rootName ?? 'pattern', label: rootName ?? 'pattern', kind: 'text', text: code.slice(root.start, root.end), from: root.start, to: root.end, min: 0, max: 1, def: 0 });
	cards.push(source);

	let patternCount = 0;
	let otherCount = 0;
	const byKind = new Map<string, RackCard>();
	/** Every call, active first and then each comment's, in the order of the code. */
	const all: SpineItem[] = [...items, ...bypassed.flatMap((b) => b.items)].sort((a, b) => a.dot - b.dot);
	for (const item of all) {
		const off = item.comment !== undefined;
		const call: RackCall = { name: item.name, from: item.dot, to: item.end };
		const commentRange = off ? { from: bypassed[item.comment!].comment.start, to: bypassed[item.comment!].comment.end } : undefined;
		if (!off && SOURCE.has(item.name)) {
			source.calls.push(call);
			const spec: ParamSpec = SOURCE_TEXT.has(item.name) ? text(item.name) : { label: item.name, min: 0, max: 24, def: 0, step: 1 };
			source.params.push(paramOf(code, model, item.name, item.name, spec, item.args[0], item.shift));
			continue;
		}
		const pattern = PATTERN_FX[item.name];
		if (pattern) {
			const n = patternCount++;
			cards.push({
				id: `p${n}`,
				kind: item.name,
				title: item.name,
				section: 'pattern',
				order: n,
				bypassed: off,
				calls: [call],
				params: item.args.flatMap((arg: Node, i: number) => {
					const spec = pattern[i] ?? genericSpec(arg, i);
					return spec ? [paramOf(code, model, `${item.name}#${i}`, item.name, spec, arg, item.shift)] : [];
				}),
				...(commentRange ? { comment: commentRange } : {}),
				bypassable: true,
			});
			continue;
		}
		const grouped = BY_CALL.get(item.name);
		if (grouped) {
			const key = off ? `${grouped.group.kind}~${item.comment}` : grouped.group.kind;
			let card = byKind.get(key);
			if (!card) {
				card = {
					id: key,
					kind: grouped.group.kind,
					title: grouped.group.title,
					section: grouped.group.section,
					order: grouped.group.order,
					bypassed: off,
					calls: [],
					params: [],
					...(commentRange ? { comment: commentRange } : {}),
					bypassable: grouped.group.kind !== 'duck' && grouped.group.kind !== 'orbit',
				};
				byKind.set(key, card);
				cards.push(card);
			}
			card.calls.push(call);
			const param = paramOf(code, model, grouped.param, item.name, grouped.group.params[grouped.param], item.args[0], item.shift);
			// The same control twice: the later call wins in superdough, so the knob shows it.
			const twice = card.params.findIndex((p) => p.name === grouped.param);
			if (twice >= 0) card.params[twice] = param;
			else card.params.push(param);
			continue;
		}
		const n = otherCount++;
		cards.push({ id: off ? `o${n}~` : `o${n}`, kind: item.name, title: item.name, section: 'other', order: 100 + n, bypassed: off, calls: [call], params: [], ...(commentRange ? { comment: commentRange } : {}), bypassable: !item.name.startsWith('_') && item.name !== 'p' });
	}
	// The knobs a card could have but the code does not write yet, in the group's order: a turn writes them.
	for (const card of cards) {
		const group = GROUPS.find((g) => g.kind === card.kind);
		if (!group || card.bypassed) continue;
		const order = Object.keys(group.params);
		for (const [name, spec] of Object.entries(group.params)) {
			if (spec.text || card.params.some((p) => p.name === name)) continue;
			// Only the first knobs of a group show when missing: Freq and Q of a filter, not its whole envelope.
			if (order.indexOf(name) > 2) continue;
			card.params.push(paramOf(code, model, name, undefined, spec, undefined, 0));
		}
		card.params.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
	}
	const sectionOrder: Record<RackSection, number> = { pattern: 0, source: 1, audio: 2, send: 3, other: 4 };
	cards.sort((a, b) => sectionOrder[a.section] - sectionOrder[b.section] || a.order - b.order || (a.calls[0]?.from ?? 0) - (b.calls[0]?.from ?? 0));

	const present = new Set(cards.filter((c) => !c.bypassed).map((c) => c.kind));
	const addable = [
		...GROUPS.filter((g) => g.add && !present.has(g.kind)).map((g) => ({ kind: g.kind, title: g.title, section: g.section })),
		...Object.keys(PATTERN_ADD).map((kind) => ({ kind, title: kind, section: 'pattern' as const })),
	];
	return { chain, name: part.name, label: part.label, ...(part.color ? { color: part.color } : {}), cards, ...filterOf(cards), addable };
}

function genericSpec(arg: Node, i: number): ParamSpec | undefined {
	if (arg?.type === 'ArrowFunctionExpression' || arg?.type === 'FunctionExpression') return undefined;
	const value = literalNumber(arg);
	if (value === undefined) return { label: `arg ${i + 1}`, min: 0, max: 1, def: 0 };
	return { label: `arg ${i + 1}`, min: Math.min(0, value), max: Math.max(1, Math.abs(value) * 2), def: value };
}

/** The filter cards as one curve: the cutoffs and Qs, the slope, the vowel, and where envelopes and patterns move them. */
function filterOf(cards: RackCard[]): { filter?: FilterSpec } {
	const live = cards.filter((c) => !c.bypassed);
	const types: [string, FilterType, string, string, string][] = [
		['highpass', 'highpass', 'hpf', 'hpq', 'hpenv'],
		['bandpass', 'bandpass', 'bpf', 'bpq', 'bpenv'],
		['lowpass', 'lowpass', 'lpf', 'lpq', 'lpenv'],
	];
	const bands: FilterBand[] = [];
	for (const [kind, type, f, q, env] of types) {
		const card = live.find((c) => c.kind === kind);
		const cutoff = card?.params.find((p) => p.name === f);
		if (!card || !cutoff || cutoff.kind === 'missing') continue;
		const qParam = card.params.find((p) => p.name === q);
		const ghosts = cutoff.kind === 'modulated' ? ghostsOf(cutoff.text) : [];
		const value = cutoff.value ?? (ghosts.length ? Math.sqrt(Math.min(...ghosts) * Math.max(...ghosts)) : 1000);
		const envelope = card.params.find((p) => p.name === env);
		if (envelope?.value) ghosts.push(Math.min(20000, value * Math.pow(2, Math.abs(envelope.value))));
		bands.push({ type, freq: value, q: qParam?.value ?? 1, ...(ghosts.length ? { ghosts } : {}), ...(cutoff.kind === 'modulated' ? { modulated: true } : {}) });
	}
	const slopeText = live.find((c) => c.kind === 'ftype')?.params[0]?.text?.replace(/["'`]/g, '').trim();
	const slope: FilterSlope = slopeText === '24db' || slopeText === '2' ? '24db' : slopeText === 'ladder' || slopeText === '1' ? 'ladder' : '12db';
	const vowelText = live.find((c) => c.kind === 'vowel')?.params[0]?.text?.replace(/["'`]/g, '').trim();
	if (!bands.length && !vowelText) return {};
	return { filter: { bands, slope, ...(vowelText ? { vowel: vowelText } : {}) } };
}

// ---- writing ---------------------------------------------------------------------------

export interface RackChange {
	card: string;
	param: string;
	value: number;
}

/** A number as the Rack writes it: rounded to the knob's step, or a thousandth of its range; a frequency to the hertz. */
export function formatRackValue(param: Pick<RackParam, 'min' | 'max' | 'step' | 'log'>, value: number): string {
	const step = param.step ?? (param.max - param.min) / 1000;
	const decimals = step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step) - 1e-9))) : 3;
	return String(Number(value.toFixed(decimals)));
}

function rackOrRefuse(code: string, chain: number): Rack | { refused: string } {
	return readRack(code, chain) ?? { refused: 'The code does not parse right now' };
}

/**
 * Knob turns written as numbers: a literal changes in place (in its quotes when it is a string), a missing call goes
 * right after the card's last call. A slider is moved live by the host and not here; a modulated value is refused.
 */
export function rackValueEdits(code: string, chain: number, changes: RackChange[]): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const edits: { from: number; to: number; insert: string }[] = [];
	const inserts = new Map<number, string>();
	for (const change of changes) {
		const card = rack.cards.find((c) => c.id === change.card);
		const param = card?.params.find((p) => p.name === change.param);
		if (!card || !param) return { refused: `No ${change.param} on ${change.card}` };
		if (card.bypassed) return { refused: `${card.title} is bypassed` };
		if (!Number.isFinite(change.value)) return { refused: 'Not a number' };
		const value = formatRackValue(param, change.value);
		if (param.kind === 'modulated' || param.kind === 'text') return { refused: `${param.label} of ${card.title} is not a plain number: edit it in the code` };
		if (param.kind === 'slider' && param.from !== undefined) {
			const inner = /^slider\(\s*/.exec(param.text ?? '');
			if (!inner) return { refused: `${param.label} follows a constant: move its slider` };
			const number = /^-?[\d.]+/.exec((param.text ?? '').slice(inner[0].length));
			if (!number) return { refused: `${param.label}: the slider has no plain number` };
			const at = param.from + inner[0].length;
			edits.push({ from: at, to: at + number[0].length, insert: value });
		} else if (param.kind === 'literal' && param.from !== undefined && param.to !== undefined) {
			const quoted = /^(["'`])/.exec(param.text ?? '');
			edits.push({ from: param.from, to: param.to, insert: quoted ? `${quoted[1]}${value}${quoted[1]}` : value });
		} else {
			const end = card.calls[card.calls.length - 1]?.to;
			if (end === undefined) return { refused: `${card.title} has no call to add ${param.name} to` };
			inserts.set(end, `${inserts.get(end) ?? ''}.${param.name}(${value})`);
		}
	}
	for (const [at, insert] of inserts) edits.push({ from: at, to: at, insert });
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/** Pin as slider: a plain number becomes `slider(value, min, max)`, so it moves live from then on. */
export function rackPinEdits(code: string, chain: number, cardId: string, name: string): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	const param = card?.params.find((p) => p.name === name);
	if (!card || !param || card.bypassed) return { refused: `No ${name} on ${cardId}` };
	if (param.kind === 'slider') return { edits: [] };
	const value = param.value ?? param.def;
	const min = Math.min(param.min, value);
	const max = Math.max(param.max, value);
	const step = param.step ? `, ${param.step}` : '';
	const slider = `slider(${formatRackValue(param, value)}, ${min}, ${max}${step})`;
	if (param.kind === 'literal' && param.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: slider }] };
	if (param.kind === 'missing') {
		const end = card.calls[card.calls.length - 1]?.to;
		if (end === undefined) return { refused: `${card.title} has no call` };
		return { edits: [{ from: end, to: end, insert: `.${param.name}(${slider})` }] };
	}
	return { refused: `${param.label} of ${card.title} is not a plain number` };
}

/**
 * The power LED of a card. On: its calls leave the spine for a block comment where the first one was, the calls
 * between them stay: `.lpf(800).room(.3).lpq(4)` -> `/* .lpf(800).lpq(4) *\/.room(.3)`. Off: they come back out of
 * the comment, which goes when it is empty. One edit either way, so one undo.
 */
export function rackBypassEdits(code: string, chain: number, cardId: string): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const card = rack.cards.find((c) => c.id === cardId);
	if (!card) return { refused: `No card ${cardId}` };
	if (!card.bypassable) return { refused: `${card.title} cannot be bypassed` };
	if (!card.bypassed) {
		const calls = [...card.calls].sort((a, b) => a.from - b.from);
		const texts = calls.map((c) => code.slice(c.from, c.to));
		if (texts.some((t) => t.includes('*/'))) return { refused: `${card.title} holds */, which would end the comment` };
		let gaps = '';
		for (let i = 1; i < calls.length; i++) gaps += code.slice(calls[i - 1].to, calls[i].from);
		return { edits: [{ from: calls[0].from, to: calls[calls.length - 1].to, insert: `/* ${texts.join('')} */${gaps}` }] };
	}
	const comment = card.comment!;
	const others = rack.cards.filter((c) => c.comment?.from === comment.from && c !== card).flatMap((c) => c.calls);
	const own = card.calls.map((c) => code.slice(c.from, c.to)).join('');
	const rest = others.sort((a, b) => a.from - b.from).map((c) => code.slice(c.from, c.to)).join('');
	return { edits: [{ from: comment.from, to: comment.to, insert: rest ? `/* ${rest} */${own}` : own }] };
}

/** Pattern FX cards dragged into a new order: the calls swap places, everything else stays where it is. */
export function rackOrderEdits(code: string, chain: number, order: string[]): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const cards = rack.cards.filter((c) => c.section === 'pattern');
	if (order.length !== cards.length || !cards.every((c) => order.includes(c.id))) return { refused: 'The pattern FX changed meanwhile' };
	const span = (card: RackCard) => {
		if (!card.bypassed) return { from: card.calls[0].from, to: card.calls[0].to };
		// A bypassed one moves with its comment, when the comment holds it alone.
		return rack.cards.filter((c) => c.comment?.from === card.comment!.from).length === 1 ? card.comment! : undefined;
	};
	const slots = cards.map(span);
	if (slots.some((s) => !s)) return { refused: 'A bypassed pattern FX shares its comment with other calls' };
	const texts = new Map(cards.map((c, i) => [c.id, code.slice(slots[i]!.from, slots[i]!.to)]));
	const edits = slots.map((slot, i) => ({ from: slot!.from, to: slot!.to, insert: texts.get(order[i])! })).filter((e) => code.slice(e.from, e.to) !== e.insert);
	return { edits: edits.sort((a, b) => b.from - a.from) };
}

/**
 * `+ Add effect`: the card's calls with their defaults at the end of the part. `values` overrides the first knobs: the
 * filter curve's double click adds a filter at the frequency clicked.
 */
export function rackAddEdits(code: string, chain: number, kind: string, values?: Record<string, number>): Edits {
	const model = readChains(code);
	if ('error' in model) return { refused: 'The code does not parse right now' };
	const statement = chainStatements(code)[chain];
	if (!statement) return { refused: 'No such part' };
	const end = expressionOf(statement).end;
	const group = GROUPS.find((g) => g.kind === kind);
	let insert = group?.add ?? PATTERN_ADD[kind];
	if (!insert) return { refused: `${kind} cannot be added` };
	if (group) {
		const rack = readRack(code, chain);
		if (rack?.cards.some((c) => c.kind === kind && !c.bypassed)) return { refused: `${group.title} is there already` };
		for (const [name, value] of Object.entries(values ?? {})) {
			const spec = group.params[name];
			if (!spec || !Number.isFinite(value)) continue;
			const written = `.${name}(${formatRackValue(spec, value)})`;
			insert = new RegExp(`\\.${name}\\(`).test(insert) ? insert.replace(new RegExp(`\\.${name}\\([^)]*\\)`), written) : insert + written;
		}
	}
	return { edits: [{ from: end, to: end, insert }] };
}

/** The slope pill: `.ftype('24db')` in place of the part's, or at its end. */
export function rackSlopeEdits(code: string, chain: number, slope: FilterSlope): Edits {
	const rack = rackOrRefuse(code, chain);
	if ('refused' in rack) return rack;
	const param = rack.cards.find((c) => c.kind === 'ftype' && !c.bypassed)?.params[0];
	if (param?.from !== undefined && param.to !== undefined) return { edits: [{ from: param.from, to: param.to, insert: `'${slope}'` }] };
	const statement = chainStatements(code)[chain];
	const end = expressionOf(statement).end;
	return { edits: [{ from: end, to: end, insert: `.ftype('${slope}')` }] };
}

/** The label the engine tags a part's notes with: `$kick`, `$#1` for the second `$:`, empty for a bare song. */
export function engineLabel(model: MixerModel, chain: number): string | undefined {
	const part = model.chains[chain];
	if (!part) return undefined;
	if (part.label === '$') return `$#${model.chains.slice(0, chain).filter((c) => c.label === '$').length}`;
	return part.label;
}
