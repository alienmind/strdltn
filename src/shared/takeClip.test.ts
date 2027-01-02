import assert from 'node:assert/strict';
import { test } from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { clipGesture, soloClipCode, type ClipEditResult } from './clipEdit.ts';
import { clipFacts } from './clipFacts.ts';
import { addEmptyPart } from './emptyPart.ts';
import { isAudioPart, placeTake, takeName } from './takeClip.ts';

const SONG = `setcpm(120/4)
const BASS = { Low: "c2*4", High: "c3*4" }
$bass: note("<Low@4 High@4>".pickRestart(BASS)).s("triangle")
$hats: s("hh*8")
`;
const TAKE = { name: 'audio_take_1', key: 'Take1', bars: 4 };

const codeOf = (result: ClipEditResult | ReturnType<typeof addEmptyPart>): string => {
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	return result.code;
};

/** When the files of part `chain` start and end, as upstream plays the song. */
async function played(code: string, chain: string, cycles = 8): Promise<string[]> {
	const { parts, error } = await upstreamSong(code, cycles);
	assert.equal(error, undefined);
	const part = parts.find((one) => one.chain === chain) ?? parts[0];
	return (part?.haps ?? []).map(({ begin, end, value }) => `${begin}-${end} ${value.s} clip ${value.clip}`);
}

test('takes of a part are counted, past the files that are there', () => {
	assert.deepEqual(takeName('$guitar', new Set()), { name: 'guitar_take_1', file: 'guitar_take_1.wav', key: 'Take1' });
	assert.deepEqual(takeName('$guitar', new Set(['guitar_take_1', 'guitar_take_2', 'kick'])), { name: 'guitar_take_3', file: 'guitar_take_3.wav', key: 'Take3' });
	assert.equal(takeName('$', new Set()).name, 'take_1');
});

test('the first take gets an audio part, and plays over its bars', async () => {
	const code = codeOf(placeTake(SONG, { start: 2 }, TAKE, 8));
	assert.ok(code.startsWith(SONG.trimEnd()));
	assert.ok(code.endsWith('\n\n$audio: s("<~@2 Take1@4 ~@2>".pickRestart({ Take1: "<audio_take_1@4>" })).clip(1)\n'), code);
	assert.equal(isAudioPart(code, 2), true);
	assert.deepEqual(await played(code, '$audio'), ['2-6 audio_take_1 clip 1']);
});

test('the next take is a clip of the same part', async () => {
	const first = codeOf(placeTake(SONG, { start: 0 }, TAKE, 8));
	const code = codeOf(placeTake(first, { chain: 2, start: 4 }, { name: 'audio_take_2', key: 'Take2', bars: 2 }, 8));
	assert.match(code, /s\("<Take1@4 Take2@2 ~@2>"\.pickRestart\(\{ Take1: "<audio_take_1@4>", Take2: "<audio_take_2@2>" \}\)\)\.clip\(1\)/);
	assert.deepEqual(await played(code, '$audio'), ['0-4 audio_take_1 clip 1', '4-6 audio_take_2 clip 1']);
});

test('a take loops in a longer clip and stops at the bar line of a shorter one', async () => {
	const waiting = codeOf(placeTake(SONG, {}, TAKE, 8));
	assert.deepEqual(await played(waiting, '$audio'), []);
	const over = (start: number, bars: number) => codeOf(placeTake(SONG, { start, bars }, TAKE, 8));
	assert.deepEqual(await played(over(0, 8), '$audio'), ['0-4 audio_take_1 clip 1', '4-8 audio_take_1 clip 1']);
	assert.deepEqual(await played(over(0, 2), '$audio'), ['0-2 audio_take_1 clip 1']);
	assert.deepEqual(await played(over(6, 4), '$audio'), ['6-8 audio_take_1 clip 1']);
	const cut = codeOf(clipGesture(over(0, 4), 2, { op: 'resize', start: 0, bars: 4, newStart: 0, newBars: 3 }, 8));
	assert.deepEqual(await played(cut, '$audio'), ['0-3 audio_take_1 clip 1']);
});

test('a take that no scene plays can be launched, and the clip window shows its sound', async () => {
	const code = codeOf(placeTake(SONG, {}, TAKE, 8));
	const solo = soloClipCode(code, 2, 'Take1');
	assert.ok(solo);
	assert.deepEqual(await played(solo, ''), ['0-4 audio_take_1 clip 1', '4-8 audio_take_1 clip 1']);
	const shown = clipFacts(codeOf(placeTake(SONG, { start: 0 }, TAKE, 8)), 2, { clip: 'Take1', bar: 0 });
	assert.equal(shown?.look, 'sample');
	assert.equal(shown?.sound, 'audio_take_1');
});

test('a part that plays notes, drums or samples at their own length takes none', () => {
	for (const chain of [0, 1]) {
		assert.equal(isAudioPart(SONG, chain), false);
		assert.match(codeOf(placeTake(SONG, { chain, start: 0 }, TAKE, 8)), /\n\$audio: s\(/);
	}
	assert.equal(isAudioPart('$a: s("vox").clip(.5)', 0), false);
	const withClip = (text: string) => isAudioPart(`$a: s("<A@4>".pickRestart({ A: "${text}" })).clip(1)`, 0);
	for (const text of ['vox', '<vox:2@4>', '<vox ~@3>', '~', '']) assert.equal(withClip(text), true, text);
	for (const text of ['bd*4', 'bd sd', 'bd, hh*8', '<bd sd>']) assert.equal(withClip(text), false, text);
	assert.equal(isAudioPart('$a: s("bd").clip(1)', 0), false);
});

test('an empty audio part waits for its first take, with a free name', () => {
	const once = codeOf(addEmptyPart(SONG, 'audio'));
	assert.match(once, /\$audio: s\("<~@8>"\.pickRestart\(\{\}\)\)\.clip\(1\)\n$/);
	assert.match(codeOf(addEmptyPart(once, 'audio')), /\$audio2: s\(/);
	assert.match(codeOf(placeTake(once, { chain: 2, start: 4 }, TAKE, 8)), /"<~@4 Take1@4>"\.pickRestart\(\{ Take1: "<audio_take_1@4>" \}\)/);
});

test('a song that does not parse is left alone', () => {
	assert.ok('refused' in placeTake('$a: s("bd', {}, TAKE, 8));
	assert.ok('refused' in placeTake(SONG, {}, TAKE, 1.5));
});
