import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partForm } from './partClips.ts';
import { placeSample, replaceBySample, sampleBars, sampleLine, sampleName, sampleText, songCps, soundsNamed, takesSamples, withSamplesListed } from './sampleClip.ts';

const SONG = `setcpm(120/4)
const HATS = { Hats: "hh*8" }
$hats: s("<~@2 Hats@6>".pickRestart(HATS)).gain(.3)
$bass: note("c2 eb2").s("sawtooth")
$kick: s("bd*4").bank("RolandTR909")
`;
const VOX = { name: 'vox', bars: 4 };
const codeOf = (result: ReturnType<typeof placeSample>) => {
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	return result.code;
};

test('a file gets a name that mini-notation reads and no sound has', () => {
	assert.equal(sampleName('Vox Take 3 (final).WAV', new Set()), 'vox_take_3_final');
	assert.equal(sampleName('Caf\u00e9.mp3', new Set(['cafe', 'cafe_2'])), 'cafe_3');
	assert.equal(sampleName('808.wav', new Set()), 'sample_808');
	assert.equal(sampleName('bd.wav', new Set()), 'my_bd');
	assert.equal(sampleName('\u58f0.wav', new Set()), 'sample');
});

test('a sample takes whole bars at the tempo of the song', () => {
	assert.equal(songCps(SONG), 0.5);
	assert.equal(songCps('$: s("bd")'), 0.5);
	assert.equal(songCps('setcpm(174/4)'), 174 / 240);
	assert.equal(sampleBars(8.01, 0.5), 4);
	assert.equal(sampleBars(8.4, 0.5), 5);
	assert.equal(sampleBars(0.2, 0.5), 1);
	assert.deepEqual([1, 2, 4].map((bars) => sampleText({ name: 'vox', bars })), ['vox', '<vox ~>', '<vox ~@3>']);
});

test('a sample dropped on a part of sounds is a clip of it, over the bars it takes', () => {
	const code = codeOf(placeSample(SONG, { chain: 0, start: 1 }, VOX, 8));
	assert.match(code, /const HATS = \{ Hats: "hh\*8", Vox: "<vox ~@3>" \}/);
	assert.match(code, /"<~ Vox@4 Hats@3>"/);
	assert.match(codeOf(placeSample(SONG, { chain: 0, start: 6 }, VOX, 8)), /"<~@2 Hats@4 Vox@2>"/);
	assert.match(codeOf(placeSample(SONG, { chain: 0, start: 0, bars: 2 }, VOX, 8)), /"<Vox@2 Hats@6>"/);
	const waiting = codeOf(placeSample(SONG, { chain: 0 }, VOX, 8));
	assert.ok(waiting.includes('Vox: ') && waiting.includes('"<~@2 Hats@6>"'));
});

test('a part of notes or of a drum bank keeps its clips: the sample gets a part of its own', () => {
	assert.deepEqual([0, 1, 2].map((chain) => takesSamples(SONG, chain)), [true, false, false]);
	for (const chain of [1, 2, undefined]) {
		const code = codeOf(placeSample(SONG, { chain, start: 2 }, VOX, 8));
		assert.ok(code.startsWith(SONG.trimEnd()));
		assert.ok(code.endsWith('\n\nconst VOX = { Vox: "<vox ~@3>" }\n$vox: s("<~@2 Vox@4 ~@2>".pickRestart(VOX))\n'), code);
		assert.equal(partForm(code, 3).form, 'clips');
	}
	const twice = codeOf(placeSample(codeOf(placeSample(SONG, {}, VOX, 8)), {}, VOX, 8));
	assert.match(twice, /const VOX2 = .*\n\$vox2: /);
});

test('a sample takes the place of a clip in its editor', () => {
	assert.match(codeOf(replaceBySample(SONG, 0, 'Hats', VOX)), /Hats: "<vox ~@3>"/);
	assert.ok('refused' in replaceBySample(SONG, 1, undefined, VOX));
	assert.match(codeOf(replaceBySample('$a: s("hh*8")', 0, undefined, { name: 'vox', bars: 1 })), /s\("vox"\)/);
});

test('a line of code plays the sample', () => {
	assert.deepEqual(sampleLine('$vox: s("x")', VOX), { line: '$vox2: s("<vox ~@3>")', bare: 'vox' });
});

test('the sounds a song names in its strings', () => {
	assert.deepEqual(soundsNamed('// vox\n$a: s("<kick:2 [~ pad]>").bank("x")', ['vox', 'kick', 'pad', 'pa']), ['kick', 'pad']);
	assert.deepEqual(soundsNamed('$a: s("bd hh:2").bank("mykit")\n$b: s("other_sd")', ['mykit_bd', 'mykit_hh', 'mykit_sd', 'other_sd']), ['mykit_bd', 'mykit_hh', 'other_sd']);
});

test('strudel.json lists the new file and keeps the others', () => {
	assert.deepEqual(JSON.parse(withSamplesListed('{"_base":"x","kick":["a.wav"]}', { vox: 'vox.wav' }) ?? ''), { _base: 'x', kick: ['a.wav'], vox: ['vox.wav'] });
	assert.deepEqual(JSON.parse(withSamplesListed(undefined, { vox: 'vox.wav' }) ?? ''), { vox: ['vox.wav'] });
	assert.equal(withSamplesListed('not json', { vox: 'vox.wav' }), undefined);
});
