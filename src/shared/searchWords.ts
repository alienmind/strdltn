// Words people search with that no sound, tag or function has, and the ones that mean the same here. Tests in
// search.test.ts.

/** Two words that are one: written together before the search is cut into words. */
const PAIRS: [RegExp, string][] = [
	[/\bhi[- ]hat/g, 'hihat'],
	[/\bbass drum/g, 'bassdrum'],
	[/\b(electric|e)[- ]piano/g, 'epiano'],
	[/\blow[- ]pass/g, 'lowpass'],
	[/\bhigh[- ]pass/g, 'highpass'],
	[/\bband[- ]pass/g, 'bandpass'],
	[/\bpiano[- ]roll/g, 'pianoroll'],
];

export const joinPairs = (query: string): string => PAIRS.reduce((text, [pair, word]) => text.replace(pair, word), query);

const SAME: Record<string, readonly string[]> = {
	vocal: ['voice'],
	vox: ['voice'],
	singer: ['voice'],
	bassdrum: ['kick'],
	hat: ['hihat'],
	rhodes: ['epiano'],
	reverb: ['room'],
	echo: ['delay'],
	lowpass: ['lpf'],
	highpass: ['hpf'],
	bandpass: ['bpf'],
	cutoff: ['lpf'],
	volume: ['gain'],
	loudness: ['gain'],
	panning: ['pan'],
	stereo: ['pan'],
	overdrive: ['distort'],
	distortion: ['distort'],
	tempo: ['cpm', 'cps'],
	bpm: ['cpm', 'cps'],
	chord: ['voicing'],
};

/** Words that say nothing in a search of several words. */
const SMALL = new Set(['a', 'an', 'the', 'of', 'for', 'with', 'and', 'in', 'to']);
export const withoutSmall = (words: string[]): string[] => {
	const rest = words.filter((word) => !SMALL.has(word));
	return rest.length ? rest : words;
};

/** A word, the word without the s of a plural, and the ones that mean the same. */
export function meanings(word: string): { exact: string[]; same: readonly string[] } {
	const exact = word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? [word, word.slice(0, -1)] : [word];
	return { exact, same: exact.flatMap((one) => (Object.hasOwn(SAME, one) ? (SAME[one] ?? []) : [])) };
}
