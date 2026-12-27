// The families of Strudel's pattern functions, and the picture ("face") the Rack draws for each: what the function did
// to the notes, from the notes the engine plays before and after the call (lensCode.ts asks for them, lens.ts reads
// them, src/devices/components/lens.ts draws them). A function with a component of its own (`swing`, `every`...) is not
// here. `coverage.ts` says where every function of upstream's reference stands.
//
// The text of each function is what `+ Add effect` writes; empty for one that needs an argument only the song knows.
import type { Signature } from './types.ts';

export type Face = 'cables' | 'cycles' | 'stereo' | 'layers' | 'dice' | 'gate' | 'ring' | 'values' | 'slices' | 'keys' | 'picks' | 'fade' | 'lanes';

export interface Family {
	face: Face;
	/** The heading in the `+` menu. */
	title: string;
	/** What the picture shows, for its tooltip. */
	hint: string;
	/** The functions by upstream's name, with what `+ Add effect` writes. */
	calls: Readonly<Record<string, string>>;
}

export const FAMILIES: readonly Family[] = [
	{
		face: 'cables',
		title: 'Move in time',
		hint: 'Notes before (top) and after (bottom): a cable goes from where each note was to where it plays now',
		calls: {
			rev: '.rev()', revv: '.revv()', palindrome: '.palindrome()', iter: '.iter(4)', iterBack: '.iterBack(4)', early: '.early(1/8)', late: '.late(1/8)',
			hurry: '.hurry(2)', compress: '.compress(.25, .75)', zoom: '.zoom(.25, .75)', fastGap: '.fastGap(2)', focus: '.focus(.25, .75)', linger: '.linger(.25)',
			ribbon: '.ribbon(0, 1)', shuffle: '.shuffle(4)', scramble: '.scramble(4)', inside: '.inside(2, rev)', outside: '.outside(2, rev)', press: '.press()',
			pressBy: '.pressBy(.25)', brak: '.brak()', within: '.within(0, .5, fast(2))', cpm: '', repeatCycles: '.repeatCycles(2)', pace: '.pace(8)',
			extend: '.extend(2)', replicate: '.replicate(2)', expand: '.expand(2)', contract: '.contract(2)', take: '.take(2)', drop: '.drop(1)', shrink: '.shrink(1)',
			grow: '.grow(1)', tour: '', zip: '', apply: '', applyN: '', compressSpan: '', focusSpan: '', zoomArc: '', zoomarc: '',
			s_taper: '', s_expand: '', s_extend: '', s_contract: '', s_add: '', s_sub: '', s_tour: '', s_zip: '', shrinklist: '', s_taperlist: '',
		},
	},
	{
		face: 'cycles',
		title: 'Which cycles',
		hint: 'Eight cycles, a cell each: lit where the function changed the notes, with the notes it plays there',
		calls: {
			every: '.every(4, rev)', firstOf: '.firstOf(4, rev)', lastOf: '.lastOf(4, rev)', when: '.when("<0 1>", rev)', whenKey: '', chunk: '.chunk(4, fast(2))', chunkBack: '.chunkBack(4, fast(2))', fastChunk: '.fastChunk(4, fast(2))',
			chunkInto: '.chunkInto(4, fast(2))', chunkBackInto: '.chunkBackInto(4, fast(2))', someCycles: '.someCycles(rev)', someCyclesBy: '.someCyclesBy(.3, rev)', always: '.always(rev)',
			never: '.never(rev)', filterWhen: '', reset: '.reset("<1 1*2>")', restart: '.restart("<1 1*2>")', resetAll: '', restartAll: '',
		},
	},
	{
		face: 'stereo',
		title: 'Left and right',
		hint: 'The notes by their place in the stereo: left above the line, right under it',
		calls: { jux: '.jux(rev)', juxBy: '.juxBy(.5, rev)' },
	},
	{
		face: 'layers',
		title: 'Copies and echoes',
		hint: 'The notes before stand in outline; what the function lays over them is filled, as high as it is loud',
		calls: {
			superimpose: '.superimpose(x => x.add(note(12)))', layer: '.layer(x => x, x => x.add(note(7)))', echo: '.echo(3, 1/8, .5)', echoWith: '.echoWith(3, 1/8, (x, n) => x.add(note(n * 12)))',
			stut: '.stut(3, .5, 1/8)', ply: '.ply(2)', plyWith: '.plyWith(3, x => x.gain(.7))', plyForEach: '.plyForEach(3, (x, n) => x.add(note(n * 12)))',
		},
	},
	{
		face: 'dice',
		title: 'Chance',
		hint: 'What the dice did in four cycles: a filled note plays as it was, a hollow one is gone, a marked one was changed',
		calls: {
			degrade: '.degrade()', degradeBy: '.degradeBy(.3)', undegrade: '.undegrade()', undegradeBy: '.undegradeBy(.3)', sometimes: '.sometimes(x => x.speed(2))', sometimesBy: '.sometimesBy(.3, x => x.speed(2))',
			often: '.often(x => x.speed(2))', rarely: '.rarely(x => x.speed(2))', almostNever: '.almostNever(x => x.speed(2))', almostAlways: '.almostAlways(x => x.speed(2))',
			seed: '.seed(1)', withSeed: '', degradeByWith: '',
		},
	},
	{
		face: 'gate',
		title: 'Gate',
		hint: 'Four cycles, a line each: a filled note comes through, a hollow one is silenced',
		calls: { mask: '.mask("<1 1 1 0>")' },
	},
	{
		face: 'ring',
		title: 'Rhythm on a ring',
		hint: 'One cycle as a clock: the notes before on the inner ring, after on the outer one',
		calls: {
			euclid: '.euclid(3, 8)', euclidRot: '.euclidRot(3, 8, 2)', euclidLegato: '.euclidLegato(3, 8)', euclidLegatoRot: '.euclidLegatoRot(3, 8, 2)', euclidish: '.euclidish(3, 8, .5)',
			beat: '.beat("0,7,10", 16)', morph: '', bjork: '', euclidrot: '', structAll: '', maskAll: '',
		},
	},
	{
		face: 'values',
		title: 'Numbers',
		hint: 'The number each note carries, over the time: dashed before, solid after',
		calls: {
			add: '.add(note(12))', sub: '.sub(note(12))', mul: '.mul(gain(.8))', div: '.div(gain(2))', round: '.round()', floor: '.floor()', ceil: '.ceil()', toBipolar: '.toBipolar()',
			fromBipolar: '.fromBipolar()', range: '.range(0, 12)', rangex: '.rangex(20, 2000)', range2: '.range2(0, 12)', ratio: '.ratio()', segment: '.segment(8)', invert: '.invert()',
			withValue: '', log: '', binary: '', set: '', keep: '', keepif: '', mod: '', pow: '', log2: '', asNumber: '', band: '', bor: '', bxor: '', blshift: '', brshift: '',
			lt: '', gt: '', lte: '', gte: '', eq: '', eqt: '', ne: '', net: '', and: '', or: '', func: '',
		},
	},
	{
		face: 'slices',
		title: 'Cut the sample',
		hint: 'The sample from start to end on the left, the time from left to right: a line for each piece, where it reads the sample',
		calls: {
			chop: '.chop(8)', striate: '.striate(6)', slice: '.slice(8, "0 .. 7")', splice: '.splice(8, "0 .. 7")', bite: '.bite(4, "0 2 1 3")', loopAt: '.loopAt(2)', loopAtCps: '', loopat: '', loopatcps: '',
			fit: '.fit()', scrub: '.scrub("0 .25 .5 .75")',
		},
	},
	{
		face: 'keys',
		title: 'Harmony',
		hint: 'The keys the part plays: faint before, lit after',
		calls: { transpose: '.transpose(12)', scaleTranspose: '.scaleTranspose(2)', rootNotes: '.rootNotes(2)', voicing: '.voicing()', voicings: '', arpWith: '' },
	},
	{
		face: 'picks',
		title: 'Pick a pattern',
		hint: 'What was picked, over the time: a color for each pick above, the notes it plays under it',
		calls: Object.fromEntries(
			['pick', 'pickmod', 'pickF', 'pickmodF', 'pickOut', 'pickmodOut', 'pickRestart', 'pickmodRestart', 'pickReset', 'pickmodReset', 'inhabit', 'inhabitmod', 'squeeze', 'choose', 'choose2', 'tag'].map((name) => [name, '']),
		),
	},
	{
		face: 'fade',
		title: 'Crossfade',
		hint: 'The crossfader between the two patterns: a segment for each place it stands at, in a blend of the two colors by how loud each side is there',
		calls: { xfade: '' },
	},
	{
		face: 'lanes',
		title: 'Shape the pattern',
		hint: 'The notes before (top) and after (bottom)',
		calls: { filter: '', filterHaps: '', filterValues: '', hush: '.hush()', struct: '.struct("t ~ t t")', as: '', velocity: '', stepcat: '', polymeter: '', ref: '', onTriggerTime: '', color: '', bypass: '', collect: '', hsl: '', hsla: '', s_polymeter: '', steps: '' },
	},
];

/** The functions whose own card has a picture of its component, which the lens does not draw again. */
export const PICTURED: ReadonlySet<string> = new Set(['fast', 'slow', 'swing', 'swingBy', 'off', 'arp', 'scale', 'chord', 'orbit']);

const BY_NAME = new Map<string, Family>();
for (const family of FAMILIES) for (const name of Object.keys(family.calls)) BY_NAME.set(name, family);

/** The family of a call, by its name or through upstream's synonyms. */
export function familyOf(name: string, signature?: Pick<Signature, 'name' | 'synonyms'>): Family | undefined {
	const names = [name, ...(signature ? [signature.name, ...(signature.synonyms ?? [])] : [])];
	if (names.some((n) => PICTURED.has(n))) return undefined;
	for (const n of names) {
		const family = BY_NAME.get(n);
		if (family) return family;
	}
	return undefined;
}

/** The families by their face, for the page. */
export function hintOf(face: Face): string {
	return FAMILIES.find((f) => f.face === face)?.hint ?? '';
}
