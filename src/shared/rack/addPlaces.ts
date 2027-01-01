// Where a device that can be added is found: a category, a group in it and a name in words. A part takes about 130
// functions, more than a list can show. The + of the Rack and the menu of a Push read this one table. A family of pattern
// functions (movers.ts, FAMILIES) gives its functions their group, so only the rest is named one by one.
import type { RackAddable } from './types.ts';

export const ADD_CATEGORIES = ['Sound', 'Audio effects', 'Modulators', 'Pattern effects', 'Shared devices', 'More'] as const;
export type AddCategory = (typeof ADD_CATEGORIES)[number];

export interface AddPlace {
	category: AddCategory;
	group: string;
	/** In words, where the function's own name says little. */
	title: string;
}

type Named = Record<string, string>;
/** Group by group, in the order they are shown; in each the kinds with their names. */
const SOUND: Record<string, Named> = {
	Envelopes: { adsr: 'Amp envelope', penv: 'Pitch envelope' },
	Layers: { detune: 'Unison', fmi: 'FM', fmops: 'FM operators', noise: 'Noise', density: 'Crackle', partials: 'Harmonics' },
	Wave: { wt: 'Wavetable', pw: 'Pulse width', warp: 'Warp', vib: 'Vibrato' },
	'Sampler and code': { begin: 'Sampler', byteBeatExpression: 'Byte beat', zzfx: 'ZzFX' },
};
const AUDIO: Record<string, Named> = {
	Filters: { lpf: 'Low-pass', hpf: 'High-pass', bpf: 'Band-pass', vowel: 'Vowel', djf: 'DJ filter', ftype: 'Slope' },
	Drive: { distort: 'Distortion', shape: 'Shape', crush: 'Bit crush', coarse: 'Sample rate', soft: 'Soft clip', hard: 'Hard clip', cubic: 'Cubic', diode: 'Diode', asym: 'Asymmetric', fold: 'Fold', sinefold: 'Sine fold', chebyshev: 'Chebyshev' },
	Space: { delay: 'Delay', room: 'Reverb', dry: 'Dry' },
	Movement: { tremolo: 'Tremolo', phaser: 'Phaser', pan: 'Pan' },
	Dynamics: { compressor: 'Compressor', transient: 'Transient', postgain: 'Gain after effects' },
	'Time and routing': { stretch: 'Stretch', bus: 'Bus', channels: 'Outputs', FX: 'FX chain', FXrelease: 'FX tail' },
};
const PATTERN: Record<string, Named> = {
	Rhythm: { swing: 'Swing', swingBy: 'Swing by' },
	Time: { fast: 'Fast', slow: 'Slow' },
	Echoes: { off: 'Copy later' },
	Chance: {},
	Harmony: { arp: 'Arpeggio' },
	Stereo: {},
	'Cut the sample': {},
	Conditions: {},
	Numbers: {},
};
/** The group of a family of pattern functions, by the title it has in the Rack. */
const FAMILY_GROUPS: Record<string, string> = {
	'Move in time': 'Time',
	'Which cycles': 'Conditions',
	'Left and right': 'Stereo',
	'Copies and echoes': 'Echoes',
	Chance: 'Chance',
	Gate: 'Rhythm',
	'Rhythm on a ring': 'Rhythm',
	'Shape the pattern': 'Rhythm',
	Numbers: 'Numbers',
	'Cut the sample': 'Cut the sample',
	Harmony: 'Harmony',
};

const named = (category: AddCategory, groups: Record<string, Named>): [string, AddPlace][] =>
	Object.entries(groups).flatMap(([group, kinds]) => Object.entries(kinds).map(([kind, title]): [string, AddPlace] => [kind, { category, group, title }]));
const KNOWN = new Map([...named('Sound', SOUND), ...named('Audio effects', AUDIO), ...named('Pattern effects', PATTERN)]);

const GROUP_ORDER = [...Object.keys(SOUND), ...Object.keys(AUDIO), ...Object.keys(PATTERN)];

export function addPlace({ kind, title, section, group }: RackAddable): AddPlace {
	// The name alone: what it does stands beside it.
	if (kind.endsWith('()')) return { category: 'Shared devices', group: group ?? '', title: title.split(':')[0]?.replace('()', '') ?? kind };
	const known = KNOWN.get(kind);
	if (known) return known;
	if (group === 'Modulators') return { category: 'Modulators', group: '', title };
	const family = section === 'pattern' && group ? FAMILY_GROUPS[group] : undefined;
	return family ? { category: 'Pattern effects', group: family, title } : { category: 'More', group: '', title };
}

export interface AddGroup {
	category: AddCategory;
	group: string;
	items: (AddPlace & { kind: string })[];
}

/** The devices by category and group, in the order of the tables; those of a group that is not in one keep theirs. */
export function addGroups(addable: readonly RackAddable[]): AddGroup[] {
	const groups = new Map<string, AddGroup>();
	for (const one of addable) {
		const place = addPlace(one);
		const key = `${place.category}/${place.group}`;
		const into = groups.get(key) ?? { category: place.category, group: place.group, items: [] };
		into.items.push({ ...place, kind: one.kind });
		groups.set(key, into);
	}
	const rank = (kind: string) => [...KNOWN.keys()].indexOf(kind);
	for (const { items } of groups.values()) items.sort((a, b) => (rank(a.kind) < 0 ? 1e3 : rank(a.kind)) - (rank(b.kind) < 0 ? 1e3 : rank(b.kind)));
	return [...groups.values()].sort((a, b) => ADD_CATEGORIES.indexOf(a.category) - ADD_CATEGORIES.indexOf(b.category) || GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
}
