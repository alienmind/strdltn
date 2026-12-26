// Where a call that no component claims stands in the Rack: the Source calls, the pattern FX, and the few audio and send
// controls that are a card of one knob in superdough's order. Everything else upstream documents is placed by the file
// its reference comes from (`patternFile`); what it does not document goes to Other.
import type { RackCall, RackSection, Signature } from './types.ts';

/** Calls of the Source section, a card each: the sound and the notes. */
export const SOURCE = new Set(['s', 'sound', 'n', 'note', 'bank', 'freq', 'scale', 'voicing', 'chord', 'dict', 'mode', 'octave', 'arp']);
/** The Source calls whose argument is a name or notes, shown as code whatever upstream declares. */
export const SOURCE_TEXT = new Set(['s', 'sound', 'note', 'bank', 'scale', 'voicing', 'chord', 'dict', 'mode', 'arp']);

/** Calls that change what plays and when: their order in the code matters, so their cards can be moved. */
export const PATTERN_FX = new Set([
	'fast', 'slow', 'hurry', 'ply', 'rev', 'palindrome', 'iter', 'iterBack', 'jux', 'juxBy', 'struct', 'mask', 'euclid', 'euclidRot',
	'euclidLegato', 'degrade', 'degradeBy', 'undegradeBy', 'sometimesBy', 'someCyclesBy', 'sometimes', 'often', 'rarely',
	'almostNever', 'almostAlways', 'swingBy', 'swing', 'echo', 'stut', 'off', 'rib', 'ribbon', 'early', 'late', 'segment', 'linger',
	'chop', 'striate', 'chunk', 'every', 'firstOf', 'lastOf', 'superimpose', 'layer', 'inside', 'outside', 'press', 'pressBy',
	'shuffle', 'scramble', 'transpose', 'trans', 'scaleTranspose', 'scaleTrans', 'strans', 'rootNotes', 'voicings', 'scrub',
]);

/** Upstream's files whose functions change what plays (pattern.mjs, signal.mjs...): a documented call of them is a pattern FX. */
const PATTERN_FILES = new Set(['pattern.mjs', 'signal.mjs', 'euclid.mjs', 'pick.mjs']);

export function patternFile(signature: Signature | undefined): boolean {
	return !!signature?.file && PATTERN_FILES.has(signature.file);
}

/**
 * Controls only SuperDirt hears, through `.osc()`: superdough 1.3.0 reads none of them, so in the browser they change
 * nothing. Their card says so, else a knob without an effect looks like a fault.
 */
export const SILENT: ReadonlySet<string> = new Set(
	('accelerate amp channel chorus delayspeed leslie lock lrate lsize octaves squiz overgain overshape panspan pansplay panwidth panorient waveloss fshift fshiftnote fshiftphase triode krush kcutoff ' +
		'octer octersub octersubsub ring ringf ringdf xsdelay tsdelay real imag enhance comb smear scram binshift hbrick lbrick expression sustainpedal voice').split(' '),
);

/** superdough's distortions by name, a function each: `.soft(2, .5)` is `.distort("2:.5:soft")`. */
export const DISTORTIONS: readonly string[] = ['soft', 'hard', 'cubic', 'diode', 'asym', 'fold', 'sinefold', 'chebyshev'];

/** What `+ Add effect` writes for a pattern FX with a component of its own; faces.ts has the others. */
export const PATTERN_ADD: Readonly<Record<string, string>> = {
	fast: '.fast(2)',
	slow: '.slow(2)',
	struct: '.struct("t ~ t t")',
	mask: '.mask("<1 1 1 0>")',
	degradeBy: '.degradeBy(.3)',
	swingBy: '.swingBy(1/6, 4)',
	swing: '.swing(4)',
	off: '.off(1/8, x => x.add(note(12)))',
	every: '.every(4, rev)',
	firstOf: '.firstOf(4, rev)',
	lastOf: '.lastOf(4, rev)',
	arp: '.arp("0 1 2 1")',
};

export interface Place {
	section: RackSection;
	/** Superdough's order: see the components' orders in components/. */
	order: number;
	add?: string;
	bypassable?: false;
	/** The heading of its group in the `+` menu. */
	group?: string;
	/** Each call of it adds to the card (`.FX(a).FX(b)`), instead of the last one taking over. */
	several?: boolean;
	/** Other names, for when upstream's reference is not there to say them. */
	aliases?: readonly string[];
}

/** Controls that are a card of their own, by upstream's name, in superdough 1.3.0's order (the loop over `FX`). */
export const PLACES: Readonly<Record<string, Place>> = {
	coarse: { section: 'audio', order: 15, add: '.coarse(4)' },
	crush: { section: 'audio', order: 16, add: '.crush(6)' },
	...Object.fromEntries(DISTORTIONS.map((name) => [name, { section: 'audio' as const, order: 18, add: `.${name}(1, .5)`, group: 'Distortions' }])),
	pan: { section: 'audio', order: 21, add: '.pan(.5)' },
	postgain: { section: 'audio', order: 23, add: '.postgain(1)' },
	FX: { section: 'audio', order: 24, add: '.FX(coarse(4), lpf(900), distort(1))', several: true },
	FXrelease: { section: 'audio', order: 25, add: '.FXrelease(1)', aliases: ['FXrel', 'FXr', 'fxr'] },
	K: { section: 'audio', order: 26, several: true },
	worklet: { section: 'audio', order: 27, several: true },
	djf: { section: 'send', order: 32, add: '.djf(.5)' },
	orbit: { section: 'send', order: 34, bypassable: false, aliases: ['o'] },
};

/** The placed control a call is, by its name or an alias: its kind (upstream's name) and place. */
export function placeOf(name: string): { kind: string; place: Place } | undefined {
	const own = PLACES[name];
	if (own) return { kind: name, place: own };
	const found = Object.entries(PLACES).find(([, place]) => place.aliases?.includes(name));
	return found && { kind: found[0], place: found[1] };
}

/** The calls a card (or several) stands for as the code writes them, in code order, once each: `attack, decay, gain`. */
export function resolvedCalls(calls: readonly RackCall[]): string[] {
	return [...new Set([...calls].sort((a, b) => a.from - b.from).map((c) => c.name))];
}

/**
 * The cards a melody part's Notes card stands for, as the Sequence does for a drum part: the `note(...)` or `n(...)` the
 * part plays, as its root or as a call. Drawn once, as the Notes card's picture, not again as a text card.
 */
export function melodyClaims(cards: readonly { id: string; title: string; section: string }[]): string[] {
	return cards.filter((c) => c.section === 'source' && (c.title === 'note' || c.title === 'n')).map((c) => c.id);
}
