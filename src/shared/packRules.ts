// Which drum or kind of sound a file of a sample pack is, read from its name and its folders. The rules are the ones of
// patchbay (github.com/alienmind/patchbay, MIT), worked out on 1332 files of ten packs; their categories have the short
// names of Strudel's drum machines here, so that a sorted pack is also a bank: `s("bd hh").bank("mypack")`.
//
// The rules are one ordered list and the first match wins: a loop before the drum in it, an open hat before a hat, a clap
// before the snare of `snare_clap`. Abbreviations match whole words only: `bd_01` is a kick, `abdomen` is not.

export const PACK_CATEGORIES = [
	{ id: 'bd', label: 'Kick' },
	{ id: 'sd', label: 'Snare' },
	{ id: 'rim', label: 'Rim' },
	{ id: 'cp', label: 'Clap' },
	{ id: 'hh', label: 'Hihat' },
	{ id: 'oh', label: 'Open hihat' },
	{ id: 'lt', label: 'Low tom' },
	{ id: 'mt', label: 'Mid tom' },
	{ id: 'ht', label: 'High tom' },
	{ id: 'cr', label: 'Crash' },
	{ id: 'rd', label: 'Ride' },
	{ id: 'sh', label: 'Shaker' },
	{ id: 'tb', label: 'Tambourine' },
	{ id: 'cb', label: 'Cowbell' },
	{ id: 'perc', label: 'Percussion' },
	{ id: 'loop', label: 'Loops' },
	{ id: 'vox', label: 'Voice' },
	{ id: 'bass', label: 'Bass' },
	{ id: 'synth', label: 'Synth' },
	{ id: 'fx', label: 'FX' },
	{ id: 'misc', label: 'Other' },
] as const;
export type PackCategory = (typeof PACK_CATEGORIES)[number]['id'];

export const isPackCategory = (value: unknown): value is PackCategory => PACK_CATEGORIES.some(({ id }) => id === value);

interface Rule {
	category: PackCategory;
	patterns: readonly RegExp[];
}

const LOOP: Rule = { category: 'loop', patterns: [/\bloop\b/, /\d{2,3}\s?bpm/, /\bbreak\b/, /\bfull.?mix\b/, /\bmix\b/, /\bsequence\b/, /\bsq\b/] };

export const PACK_RULES: readonly Rule[] = [
	LOOP,
	// Not a bare `oh`: of the 1332 files it named one, and that was a voice.
	{ category: 'oh', patterns: [/open.?hat/, /\bohh\b/, /\boh.?hat\b/] },
	{ category: 'hh', patterns: [/closed.?hat/, /\bch\b/, /hi.?hat/, /\bhh\b/, /hat/] },
	{ category: 'cp', patterns: [/clap/, /\bclp\b/, /\bcp\b/, /snap/] },
	{ category: 'rim', patterns: [/\brim/, /\brs\b/, /side.?stick/] },
	{ category: 'sd', patterns: [/snare/, /\bsd\b/, /\bsnr\b/] },
	{ category: 'bd', patterns: [/kick/, /\bbd\b/, /bass.?drum/, /\b808\b/, /thump/, /\bbdrum/] },
	{ category: 'lt', patterns: [/\blow?.?tom/, /\bfloor.?tom/, /\btom.?low?\b/, /\blt\b/] },
	{ category: 'ht', patterns: [/\bhi(gh)?.?tom/, /\btom.?hi(gh)?\b/, /\bht\b/] },
	{ category: 'mt', patterns: [/\btom\b/, /\btm\b/, /\bmid.?tom/, /\bmt\b/] },
	{ category: 'sh', patterns: [/shaker/] },
	{ category: 'tb', patterns: [/tamb/] },
	{ category: 'cb', patterns: [/cowbell/] },
	{ category: 'cr', patterns: [/crash/, /splash/, /\bcym/, /\bcy\b/] },
	{ category: 'rd', patterns: [/\bride\b/] },
	{ category: 'perc', patterns: [/perc/, /conga/, /bongo/, /glitch/, /clave/, /wood/, /block/, /click/, /\bpc\b/, /\bbell\b/] },
	{ category: 'vox', patterns: [/vox/, /vocal/, /voice/, /\btalk\b/] },
	{ category: 'fx', patterns: [/\bfx\b/, /\bhit\b/, /impact/, /riser/, /sweep/, /nois/, /drop/, /drone/, /atmo/, /alarm/, /screech/, /siren/] },
	{ category: 'synth', patterns: [/stab/, /chord/, /\bsyn\b/, /\bsy\b/, /synth/] },
	{ category: 'bass', patterns: [/\bbass\b/] },
];

/** The words that say loop in the name of a folder. Not a tempo: `Kit 01 G# 126 BPM/` holds single hits. */
const FOLDER_LOOP = [/\bloop/, /\bbreak\b/, /\bsequence\b/];

export interface Verdict {
	category: PackCategory;
	/** What said so: a folder that says loop, the name of the file, or the name of a folder. */
	by: 'loop folder' | 'name' | 'folder';
	/** The name that was read. */
	from: string;
}

const words = (text: string): string => text.replace(/[_\-.()[\]]+/g, ' ').toLowerCase();
const ruleOf = (rules: readonly Rule[], name: string) => rules.find(({ patterns }) => patterns.some((pattern) => pattern.test(words(name))))?.category;

/**
 * What a file is, by its path inside the pack with `/`. Undefined when neither its name nor a folder says it. The folder of
 * the pack itself is not in the path: "Bass House Vol 1" says nothing about each of its files.
 */
export function classify(path: string): Verdict | undefined {
	const folders = path.split('/');
	const name = (folders.pop() ?? '').replace(/\.\w+$/, '');
	folders.reverse();
	const loops = folders.find((folder) => FOLDER_LOOP.some((pattern) => pattern.test(words(folder))));
	if (loops !== undefined) return { category: 'loop', by: 'loop folder', from: loops };
	const named = ruleOf(PACK_RULES, name);
	if (named) return { category: named, by: 'name', from: name };
	// The tempo of a folder is the one of its kit, so the loop rule is left out here.
	const rules = PACK_RULES.filter((rule) => rule !== LOOP);
	for (const folder of folders) {
		const category = ruleOf(rules, folder);
		if (category) return { category, by: 'folder', from: folder };
	}
	return undefined;
}
