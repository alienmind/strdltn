// Songs as our writers leave them, evaluated by upstream Strudel in Node: what strudel.cc would play. Each writer's own
// test checks the text; this one checks that the text plays (no error) and plays what the view says.
import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { autoWriteEdits } from './autoCode.ts';
import { clipGesture } from './clipEdit.ts';
import { macroMapEdits, macroMappingEdits, macroRenameEdits } from './macroCode.ts';
import { midiInEdits } from './midiIn.ts';
import { must } from './must.ts';
import { readChains, type Edits } from './chains.ts';

function apply(code: string, result: Edits): string {
	if ('refused' in result) throw new Error(result.refused);
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

type Played = Awaited<ReturnType<typeof upstreamSong>>;

async function play(code: string, cycles: number): Promise<Played> {
	const song = await upstreamSong(code, cycles);
	assert.equal(song.error, undefined, `upstream refused:\n${code}`);
	return song;
}

/** The value of `field` of the part's haps that start in [from, to). */
function valuesIn(song: Played, chain: string, field: string, from: number, to: number): number[] {
	const part = song.parts.find((p) => p.chain === chain);
	assert.ok(part, `no part ${chain} in ${song.parts.map((p) => p.chain).join(', ')}`);
	return part.haps.filter((h) => h.begin >= from - 1e-9 && h.begin < to - 1e-9).map((h) => Number(h.value[field]));
}

const AUTO_SONG = 'setcps(0.5)\n// @length 8\nconst VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(VOL)\n';

test('U3: a recorded automation curve plays on upstream: the ramp rises, then the value holds', async () => {
	const code = apply(AUTO_SONG, autoWriteEdits(AUTO_SONG, 'VOL', [[0, 0.2], [4, 0.8]], { on: true, length: 8 }));
	assert.match(code, /\.gain\(arrange\(\[4, saw\.range\(0\.2, 0\.8\)\.slow\(4\)\], \[4, "0\.8"\]\)\/\*auto VOL\*\/\)/);
	const song = await play(code, 8);
	const ramp = valuesIn(song, '$drums', 'gain', 0, 4);
	assert.equal(ramp.length, 16);
	for (let i = 1; i < ramp.length; i++) assert.ok(must(ramp[i], 'a ramp value') > must(ramp[i - 1], 'a ramp value'), `the ramp rises: ${ramp.join(' ')}`);
	assert.ok(must(ramp[0], 'ramp[0]') >= 0.2 - 1e-6 && ramp.at(-1)! <= 0.8 + 1e-6, ramp.join(' '));
	assert.ok(Math.abs(must(ramp[8], 'ramp[8]') - 0.5) < 0.05, `halfway at cycle 2: ${ramp[8]}`);
	assert.deepEqual(new Set(valuesIn(song, '$drums', 'gain', 4, 8)), new Set([0.8]));
});

test('U3: the curve loops with the song length', async () => {
	const code = apply(AUTO_SONG, autoWriteEdits(AUTO_SONG, 'VOL', [[0, 0.2], [4, 0.8]], { on: true, length: 8 }));
	const song = await play(code, 16);
	assert.deepEqual(valuesIn(song, '$drums', 'gain', 8, 12), valuesIn(song, '$drums', 'gain', 0, 4));
});

test('U9: a bent segment plays saw.pow(k): the same ends, the middle below the straight line for k > 1', async () => {
	const straight = await play(apply(AUTO_SONG, autoWriteEdits(AUTO_SONG, 'VOL', [[0, 0.2], [4, 0.8]], { on: true, length: 8 })), 8);
	const bentCode = apply(AUTO_SONG, autoWriteEdits(AUTO_SONG, 'VOL', [[0, 0.2, 2], [4, 0.8]], { on: true, length: 8 }));
	assert.match(bentCode, /saw\.pow\(2\)\.range\(0\.2, 0\.8\)\.slow\(4\)/);
	const bent = await play(bentCode, 8);
	const line = valuesIn(straight, '$drums', 'gain', 0, 4);
	const curve = valuesIn(bent, '$drums', 'gain', 0, 4);
	assert.ok(Math.abs(must(curve[0], 'curve[0]') - must(line[0], 'line[0]')) < 1e-6, 'same start');
	assert.ok(must(curve[8], 'curve[8]') < must(line[8], 'line[8]') - 0.05, `the middle is lower: ${curve[8]} vs ${line[8]}`);
	assert.ok(Math.abs(must(curve[8], 'curve[8]') - (0.2 + 0.6 * 0.25)) < 0.05, `t^2 at the middle: ${curve[8]}`);
	assert.deepEqual(new Set(valuesIn(bent, '$drums', 'gain', 4, 8)), new Set([0.8]));
});

test('U7: a curve turned off plays the slider again on upstream', async () => {
	const code = apply(AUTO_SONG, autoWriteEdits(AUTO_SONG, 'VOL', [[0, 0.2], [4, 0.8]], { on: false, length: 8 }));
	assert.match(code, /\.gain\(VOL\/\*auto off arrange\(/);
	assert.deepEqual(new Set(valuesIn(await play(code, 4), '$drums', 'gain', 0, 4)), new Set([0.5]));
});

const CLIP_SONG = 'setcpm(120/4)\n// @length 8\n$bass: note("c2 eb2 g2 bb2").s("sawtooth").lpf(800)\n$drums: s("bd*4, hh*8")\n';

test('C13: a part in clip form plays each clip for its bars on upstream, an empty run silent', async () => {
	const deleted = clipGesture(CLIP_SONG, 0, { op: 'delete', start: 4, bars: 4 }, 8);
	assert.ok(!('refused' in deleted), 'refused' in deleted ? deleted.refused : '');
	const added = clipGesture(deleted.code, 0, { op: 'draw', start: 6, bars: 2 }, 8);
	assert.ok(!('refused' in added), 'refused' in added ? added.refused : '');
	const withNotes = added.code.replace(`${added.key}: "~"`, `${added.key}: "g2*2"`);
	assert.match(withNotes, /"<Bass@4 ~@2 B@2>"\.pickRestart\(BASS\)/);
	const song = await play(withNotes, 8);
	const bass = song.parts.find((p) => p.chain === '$bass')!;
	const notesIn = (from: number, to: number) => bass.haps.filter((h) => h.begin >= from && h.begin < to).map((h) => h.value.note);
	assert.deepEqual(notesIn(0, 1), ['c2', 'eb2', 'g2', 'bb2']);
	assert.deepEqual(notesIn(3, 4), ['c2', 'eb2', 'g2', 'bb2']);
	assert.deepEqual(notesIn(4, 6), []);
	assert.deepEqual(notesIn(6, 8), ['g2', 'g2', 'g2', 'g2']);
	// The drums are not touched and play every bar.
	assert.equal(song.parts.find((p) => p.chain === '$drums')!.haps.filter((h) => h.begin >= 4 && h.begin < 6).length, 24);
});

const MACRO_SONG = [
	'setcps(0.5)',
	'const VOL = slider(0.5, 0, 1)',
	'const CUT = slider(1200, 200, 4000)',
	'$drums: s("bd*4, hh*8").gain(VOL)',
	'$synth: note("c3 e3 g3 b3").s("sawtooth").lpf(CUT)',
	'',
].join('\n');

/** The song with macro 1 on VOL and CUT, CUT inverted, renamed BUILDUP and turned to `value`. */
function buildup(value: number): string {
	const sliders = (code: string) => {
		const model = readChains(code);
		if ('error' in model) throw new Error(model.error);
		return model.sliders;
	};
	let code = apply(MACRO_SONG, macroMapEdits(MACRO_SONG, 0, sliders(MACRO_SONG).findIndex((s) => s.constant === 'VOL')));
	code = apply(code, macroMapEdits(code, 0, sliders(code).findIndex((s) => s.constant === 'CUT')));
	code = apply(code, macroMappingEdits(code, 0, 'CUT', { min: 4000, max: 200 }));
	code = apply(code, macroRenameEdits(code, 0, 'BUILDUP'));
	return code.replace('const BUILDUP = slider(0, 0, 1)', `const BUILDUP = slider(${value}, 0, 1)`);
}

test('M5-10: a macro written as BUILDUP.range(...) plays on upstream and moves both parts', async () => {
	const code = buildup(0.25);
	assert.match(code, /\/\/ @macro 1 BUILDUP\nconst BUILDUP = slider\(0\.25, 0, 1\)/);
	assert.match(code, /\.gain\(BUILDUP\.range\(0, 1\)\/\*macro VOL\*\/\)/);
	assert.match(code, /\.lpf\(BUILDUP\.range\(4000, 200\)\/\*macro CUT\*\/\)/);
	const song = await play(code, 1);
	assert.deepEqual(new Set(valuesIn(song, '$drums', 'gain', 0, 1)), new Set([0.25]));
	assert.deepEqual(new Set(valuesIn(song, '$synth', 'cutoff', 0, 1)), new Set([3050]));
	const top = await play(buildup(1), 1);
	assert.deepEqual(new Set(valuesIn(top, '$synth', 'cutoff', 0, 1)), new Set([200]));
});

const MIDIIN_SONG = '$lead: note("c3 e3 g3 b3").s("sawtooth")\n$hats: s("hh*8")\n';

test('X30: a part with .midiin(...) and its notes off plays on upstream: silent, nothing fails', async () => {
	const code = apply(MIDIIN_SONG, midiInEdits(MIDIIN_SONG, 0, 'My Keyboard'));
	assert.match(code, /register\('midiin', \(port, pat\) => pat\)/);
	assert.match(code, /note\("~"\/\*off "c3 e3 g3 b3"\*\/\)\.s\("sawtooth"\)\.midiin\('My Keyboard'\)/);
	const song = await play(code, 2);
	assert.equal(song.parts.find((p) => p.chain === '$lead')?.haps.length ?? 0, 0);
	assert.equal(song.parts.find((p) => p.chain === '$hats')?.haps.length, 16);
	// MIDI in off: the notes play again.
	const back = await play(apply(code, midiInEdits(code, 0, undefined)), 1);
	assert.equal(back.parts.find((p) => p.chain === '$lead')?.haps.length, 4);
});

const MIDIIN_CLIPS = 'const BASS = { A: "0 2", B: "4" }\n$bass: n("<A@2 ~ B>".pickRestart(BASS)).scale("c:minor")\n$hats: s("hh*8")\n';

test('X30: a part in clip form with MIDI in plays silence on upstream, every clip; taken away, it plays as before', async () => {
	const before = await play(MIDIIN_CLIPS, 4);
	const code = apply(MIDIIN_CLIPS, midiInEdits(MIDIIN_CLIPS, 0, 'My Keyboard'));
	assert.match(code, /n\("~"\/\*off "<A@2 ~ B>"\.pickRestart\(BASS\)\*\/\)\.scale\("c:minor"\)\.midiin\('My Keyboard'\)/);
	const song = await play(code, 4);
	assert.equal(song.parts.find((p) => p.chain === '$bass')?.haps.length ?? 0, 0);
	assert.equal(song.parts.find((p) => p.chain === '$hats')?.haps.length, 32);
	const back = await play(apply(code, midiInEdits(code, 0, undefined)), 4);
	const bass = (s: Played) => JSON.stringify(s.parts.find((p) => p.chain === '$bass')?.haps);
	assert.equal(bass(back), bass(before));
	assert.equal(before.parts.find((p) => p.chain === '$bass')?.haps.length, 5);
});
