// A recorded take in the song: its name and file, and the edit that makes it a clip of an audio part. Such a part plays
// whole files, one note as long as the clip:
//
//     $guitar: s("<Take1@8>".pickRestart({ Take1: "<guitar_take_1@4>" })).clip(1)
//
// `.clip(1)` ends the file where its clip ends, so a clip cut short in the Arrangement stops at its bar line.
import { songBars, songSections } from './arrangement.ts';
import { clipGesture, type ClipEditResult } from './clipEdit.ts';
import { parseArrangement } from './controls.ts';
import { addSilentPart } from './emptyPart.ts';
import type { PartEdit } from './partMove.ts';
import { callsOf, sampleName, type SampleClip, type SamplePlace, takesSamples } from './sampleClip.ts';
import { songParts } from './songParts.ts';

/** What a part gets when a take needs one. */
const AUDIO_PART = 'audio';

export interface TakeName {
	/** The sound of the song. */
	name: string;
	/** Its file, in the samples folder of the song. */
	file: string;
	/** Its clip in the part. */
	key: string;
}

/** The next take of part `part` (`$guitar`), with the sounds of the samples folder in `taken`. */
export function takeName(part: string, taken: ReadonlySet<string>): TakeName {
	for (let n = 1; ; n++) {
		const name = sampleName(`${part} take ${n}`, new Set());
		if (!taken.has(name)) return { name, file: `${name}.wav`, key: `Take${n}` };
	}
}

/** Whether part `chain` plays whole files: a take can be one of its clips. */
export function isAudioPart(code: string, chain: number): boolean {
	if (!takesSamples(code, chain)) return false;
	const clip = callsOf(code, chain)?.find(({ name }) => name === 'clip');
	return clip?.args[0]?.type === 'Literal' && clip.args[0].value === 1;
}

/** The song with an empty audio part behind the others. */
export function addAudioPart(song: string, name = AUDIO_PART): PartEdit {
	return addSilentPart(song, `$${name}`, (clips) => `$${name}: s(${clips}).clip(1)`);
}

/**
 * The song with the take as a clip at `place`, `total` bars long: a clip of the audio part there, or of a new one when
 * there is none or the part plays something else. Without `start` no scene plays it, until it is launched.
 */
export function placeTake(song: string, place: SamplePlace, take: SampleClip & { key: string }, total = songBars(songSections(parseArrangement(song).sections))): ClipEditResult {
	if (!Number.isInteger(total) || total < 1) return { refused: 'the song is not a whole number of bars long' };
	let code = song;
	let { chain } = place;
	if (chain === undefined || !isAudioPart(code, chain)) {
		const added = addAudioPart(code);
		if ('refused' in added) return added;
		code = added.code;
		chain = songParts(code).at(-1)?.chain ?? 0;
	}
	const clip = { text: `<${take.name}@${take.bars}>`, key: take.key, bars: take.bars };
	if (place.start === undefined) return clipGesture(code, chain, { op: 'paste' }, total, clip);
	const to = Math.min(place.start, total - 1);
	return clipGesture(code, chain, { op: 'paste', to, bars: Math.min(place.bars ?? take.bars, total - to) }, total, clip);
}
