// An audio file dropped into a song: the name its sound gets, the bars it takes, and the edit that plays it, as a clip of
// a part (partClips.ts), as a part of its own, or as a line of code. The file goes into the samples folder, so
// `s("vox")` plays `samples/vox.wav`.
import { parseSong } from './ast.ts';
import { spine } from './callSpine.ts';
import { chainStatements, expressionOf } from './chains.ts';
import { type ClipEditResult, clipGesture, clipsName } from './clipEdit.ts';
import { uniqueLabel } from './drop.ts';
import { follow } from './follow.ts';
import { GM_DRUMS } from './gmDrums.ts';
import { overwrite, partForm, writeRuns } from './partClips.ts';
import { splitBank } from './tags.ts';
import { findTempo } from './tempo.ts';

export const AUDIO_FILE = /\.(wav|mp3|ogg|flac|m4a|aac|aif|aiff)$/i;

/** An audio file as the page read it. */
export interface SampleFile {
	name: string;
	data: Uint8Array;
	seconds: number;
}

/** Where a file is dropped: on a part, or on none, over these bars. No `start`: a clip that no scene plays. */
export interface SamplePlace {
	chain?: number | undefined;
	start?: number | undefined;
	bars?: number | undefined;
}

/** A sound of the song and how many bars its file lasts. */
export interface SampleClip {
	name: string;
	bars: number;
}

/** Sounds a sample may not take the name of: a song that plays them would play the file. */
const RESERVED = new Set([...Object.keys(GM_DRUMS), 'sine', 'saw', 'sawtooth', 'square', 'triangle', 'tri', 'supersaw', 'pulse', 'sbd', 'white', 'pink', 'brown', 'crackle', 'bytebeat']);

/** A text without its accents. */
export const withoutAccents = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** A text as one word of mini-notation: small letters, digits and `_`. Empty when it has none of them. */
export const plainWord = (text: string): string =>
	withoutAccents(text)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '');

/** The sound's name for a file: what mini-notation reads as one word, and `taken` does not have. */
export function sampleName(file: string, taken: ReadonlySet<string>): string {
	const plain = plainWord(file.replace(AUDIO_FILE, ''));
	const word = /^[a-z]/.test(plain) ? plain : `sample${plain && `_${plain}`}`;
	const base = RESERVED.has(word) ? `my_${word}` : word;
	if (!taken.has(base)) return base;
	for (let i = 2; ; i++) if (!taken.has(`${base}_${i}`)) return `${base}_${i}`;
}

/** The cycles a second a song says it plays at; Strudel's own 0.5 when it does not say it as a number. */
export function songCps(code: string): number {
	try {
		const bpm = findTempo(parseSong(code).body)?.bpm;
		return bpm && bpm > 0 ? bpm / 240 : 0.5;
	} catch {
		return 0.5;
	}
}

/** The whole bars a file of `seconds` takes. A loop a few milliseconds over its bars is not given one more. */
export const sampleBars = (seconds: number, cps: number): number => Math.max(1, Math.ceil(seconds * cps - 0.03));

/** The clip's string: the sound on the first bar, and rests while it rings on. */
export const sampleText = ({ name, bars }: SampleClip): string => (bars > 1 ? `<${name} ~${bars > 2 ? `@${bars - 1}` : ''}>` : name);

/** The clip's name in the part: `my_vox` as `MyVox`. */
const clipKey = (name: string): string =>
	name
		.split('_')
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join('');

/** The calls of part `chain`, with their arguments. */
export function callsOf(code: string, chain: number): ReturnType<typeof spine> | undefined {
	const statement = chainStatements(code)[chain];
	return statement && spine(follow(parseSong(code), expressionOf(statement)));
}

/** Whether a clip of part `chain` can name any sound: its clips are of `s(...)`, and no bank stands before the names. */
export function takesSamples(code: string, chain: number): boolean {
	const form = partForm(code, chain);
	const call = form.form === 'clips' ? form.clips.call : form.form === 'plain' ? form.call : undefined;
	if (call !== 's' && call !== 'sound') return false;
	const calls = callsOf(code, chain);
	return !!calls && !calls.some(({ name }) => name === 'bank' || name === 'note' || name === 'n');
}

/** The song with the sample as a part of its own, after its last line. */
function newPart(code: string, { start = 0, bars }: SamplePlace, sample: SampleClip, total: number): ClipEditResult {
	const label = uniqueLabel(sample.name, code);
	const object = clipsName(code, label.slice(1));
	const key = clipKey(sample.name);
	const at = Math.min(start, total - 1);
	const runs = overwrite([{ bars: total }], at, Math.min(bars ?? sample.bars, total - at), key, total);
	const body = code.trimEnd();
	return { code: `${body}${body ? '\n\n' : ''}const ${object} = { ${key}: "${sampleText(sample)}" }\n${label}: s("${writeRuns(runs)}".pickRestart(${object}))\n`, key };
}

/**
 * The song after a sample is dropped at `place`, `total` bars long: a clip of the part there, or a part of its own when
 * there is none or its clips are notes.
 */
export function placeSample(code: string, place: SamplePlace, sample: SampleClip, total: number): ClipEditResult {
	if (!Number.isInteger(total) || total < 1) return { refused: 'the song is not a whole number of bars long' };
	const { chain, start } = place;
	if (chain === undefined || !takesSamples(code, chain)) return newPart(code, place, sample, total);
	const at = start === undefined ? undefined : Math.min(start, total - 1);
	const bars = Math.min(place.bars ?? sample.bars, total - (at ?? 0));
	return clipGesture(code, chain, { op: 'paste', bars, ...(at === undefined ? {} : { to: at }) }, total, { text: sampleText(sample), key: clipKey(sample.name), bars: sample.bars });
}

/** The song with clip `key` of a part (its one string, without a key) playing the sample instead. */
export function replaceBySample(code: string, chain: number, key: string | undefined, sample: SampleClip): ClipEditResult {
	if (!takesSamples(code, chain)) return { refused: 'this part plays notes or a drum bank: drop the sample on an empty place of the Clips view or the Arrangement for a part of its own' };
	const form = partForm(code, chain);
	const literal = form.form === 'plain' ? form.literal : form.form === 'clips' ? form.clips.clips.find((clip) => clip.key === key)?.literal : undefined;
	if (!literal) return { refused: 'the clip is not one plain string' };
	return { code: code.slice(0, literal.from) + sampleText(sample) + code.slice(literal.to) };
}

/** A line that plays the sample, after the line of `offset`, or its name alone inside a string. */
export function sampleLine(code: string, sample: SampleClip): { line: string; bare: string } {
	return { line: `${uniqueLabel(sample.name, code)}: s("${sampleText(sample)}")`, bare: sample.name };
}

/** The sounds of `names` that a string of the song names: `"<vox ~>"`, `'vox:2'`, or `"bd"` with the bank of `mykit_bd`. */
export function soundsNamed(code: string, names: readonly string[]): string[] {
	const words = new Set([...code.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].flatMap((found) => (found[1] ?? found[2] ?? found[3] ?? '').split(/[^\w-]+/)));
	return names.filter((name) => {
		const split = splitBank(name);
		return words.has(name) || (!!split && words.has(split.bank) && words.has(split.sound));
	});
}

/** `strudel.json` of the samples folder, which strudel.cc reads, with the new files: one of a sound, or its variations. Undefined when it is not a map we can read. */
export function withSamplesListed(json: string | undefined, added: Record<string, string | readonly string[]>): string | undefined {
	let map: unknown = {};
	try {
		if (json?.trim()) map = JSON.parse(json);
	} catch {
		return undefined;
	}
	if (typeof map !== 'object' || map === null || Array.isArray(map)) return undefined;
	const listed = Object.fromEntries(Object.entries(added).map(([name, files]) => [name, [files].flat()]));
	return `${JSON.stringify({ ...map, ...listed }, null, '\t')}\n`;
}
