import assert from 'node:assert/strict';
import test from 'node:test';
import { readClipSource } from './clip.ts';
import { clipCycle, fitRuns, nextKey, overwrite, parseRuns, partForm, placeRuns, selectorBounds, writeRuns } from './partClips.ts';
import { melodyEdits, readMelody } from './pianoroll.ts';

const SONG = `setcpm(120/4)
const BASS = { A: "c2 ~ c2 eb2", B: "<f2 ab2> ~ c3 g2" }
// @color blue
$bass: note("<A@4 A@8 B@8>".pickRestart(BASS)).s("sawtooth")
$lead: note("c4 e4 g4").s("square")
$pad: note(irand(8)).s("sine")
`;

test('a clip is read from the bar of its own string that plays: every run starts it again', () => {
	const song = 'const BASS = { A: "a1", B: "<c3 d3 e3>" }\n$bass: note("<A@4 B@4>".pickRestart(BASS))\n';
	const form = partForm(song, 0);
	if (form.form !== 'clips') throw new Error('not in clip form');
	assert.deepEqual([4, 6, 7, 12, 0].map((bar) => clipCycle(form.clips, 'B', bar)), [0, 2, 3, 0, 0]);
	const source = readClipSource(song, 0, 'B');
	if (!source) throw new Error('no clip');
	const at = clipCycle(form.clips, 'B', 4);
	const melody = readMelody(source, 3, at);
	if ('error' in melody) throw new Error(melody.error);
	assert.deepEqual(melody.notes.map((n) => n.pitch), [48, 50, 52]);
	const moved = melody.notes.map((n, i) => (i ? n : { ...n, pitch: 55 }));
	const edits = melodyEdits(song, source, moved, 3, { style: 'names', flats: false, velocity: false, from: at });
	assert.equal('edits' in edits && edits.edits[0]?.insert, '<g3 d3 e3>');
});

test('a selector reads as runs, with ~ for an empty run and 1 bar when no @', () => {
	assert.deepEqual(parseRuns('<A@4 ~@2 B>'), [{ key: 'A', bars: 4 }, { bars: 2 }, { key: 'B', bars: 1 }]);
	assert.deepEqual(parseRuns(' < A@2\n B@2 > '), [{ key: 'A', bars: 2 }, { key: 'B', bars: 2 }]);
});

test('a selector that is not one alternation of keys is not read', () => {
	for (const text of ['A', 'A B', '<A [B C]>', '<A@1.5>', '<A@0>', '<1@4>', '<A*2>', '<>']) assert.equal(parseRuns(text), undefined, text);
});

test('runs are written back short: no @1, empty neighbours merged', () => {
	assert.equal(writeRuns([{ key: 'A', bars: 1 }, { bars: 2 }, { bars: 2 }, { key: 'B', bars: 8 }]), '<A ~@4 B@8>');
	assert.equal(writeRuns([]), '<~>');
});

test('runs are fitted to the song: cut, or padded with an empty run', () => {
	assert.deepEqual(fitRuns([{ key: 'A', bars: 4 }, { key: 'B', bars: 8 }], 6), [{ key: 'A', bars: 4 }, { key: 'B', bars: 2 }]);
	assert.deepEqual(fitRuns([{ key: 'A', bars: 4 }], 6), [{ key: 'A', bars: 4 }, { bars: 2 }]);
});

test('a clip placed over others replaces what it covers and keeps both sides', () => {
	const runs = [{ key: 'A', bars: 8 }];
	assert.equal(writeRuns(overwrite(runs, 2, 3, 'B', 8)), '<A@2 B@3 A@3>');
	assert.equal(writeRuns(overwrite(runs, 0, 8, undefined, 8)), '<~@8>');
	assert.equal(writeRuns(overwrite(runs, 6, 4, 'B', 8)), '<A@6 B@2>');
	assert.equal(writeRuns(overwrite([{ key: 'A', bars: 2 }, { key: 'B', bars: 2 }], 1, 2, undefined, 4)), '<A ~@2 B>');
});

test('runs know the bar they start on', () => {
	assert.deepEqual(
		placeRuns([{ key: 'A', bars: 4 }, { bars: 2 }]).map((run) => run.start),
		[0, 4],
	);
});

test('new clip keys are the next free letter', () => {
	assert.equal(nextKey([]), 'A');
	assert.equal(nextKey(['A', 'B', 'D']), 'C');
	assert.equal(nextKey('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')), 'A2');
});

test('a part in clip form gives its runs, its clips and the strings', () => {
	const form = partForm(SONG, 0);
	assert.equal(form.form, 'clips');
	if (form.form !== 'clips') return;
	const { clips } = form;
	assert.equal(clips.name, 'BASS');
	assert.equal(clips.total, 20);
	assert.deepEqual(clips.runs, [
		{ key: 'A', bars: 4, start: 0 },
		{ key: 'A', bars: 8, start: 4 },
		{ key: 'B', bars: 8, start: 12 },
	]);
	assert.deepEqual(
		clips.clips.map((clip) => [clip.key, clip.literal?.text]),
		[
			['A', 'c2 ~ c2 eb2'],
			['B', '<f2 ab2> ~ c3 g2'],
		],
	);
	assert.equal(SONG.slice(clips.selector.from, clips.selector.to), '<A@4 A@8 B@8>');
});

test('a part of one plain string can become clip form; one built by code cannot', () => {
	const lead = partForm(SONG, 1);
	assert.equal(lead.form, 'plain');
	if (lead.form === 'plain') assert.equal(lead.literal.text, 'c4 e4 g4');
	assert.equal(partForm(SONG, 2).form, 'other');
});

test('a part of the older form with part(LIST) is left alone', () => {
	const code = 'const BARS = [4, 4]\nconst part = (l) => arrange(...BARS.map((b, i) => [b, reify(l[i])]))\nconst KICK_IN = [0, 1]\n$kick: s("bd*4").mask(part(KICK_IN))\n';
	const form = partForm(code, 0);
	assert.equal(form.form, 'other');
	if (form.form === 'other') assert.match(form.reason, /part\(/);
});

test('an inline object of clips is read too, and a selector of the wrong shape is not', () => {
	assert.equal(partForm('$a: s("<A@2>".pickRestart({ A: "bd*4" }))\n', 0).form, 'clips');
	assert.equal(partForm('$a: s("A".pickRestart({ A: "bd*4" }))\n', 0).form, 'other');
	assert.equal(partForm('$a: s("<A@2>".pickRestart(NOPE))\n', 0).form, 'other');
});

test('the bounds of a song in clip form are where any selector changes run', () => {
	assert.deepEqual(selectorBounds(SONG)?.bounds, [4, 12, 20]);
	assert.equal(selectorBounds('$a: s("bd")\n'), undefined);
});

test('the selectors of other authors give a song without arrange its sections: an array selector and a mask', () => {
	assert.deepEqual(selectorBounds('const song = "<0@6 1@6>/4"\n$: n(song.pickRestart(["0 1", "2 3"]))\n')?.bounds, [24, 48]);
	assert.deepEqual(selectorBounds('stack(s("bd*4").mask("<0!3 1 0!4>"), s("hh*8"))\n')?.bounds, [3, 4, 8]);
	assert.equal(selectorBounds('$: n("<0 1>*2".pickRestart(["0", "1"]))\n'), undefined);
});

test('the clip of a cut sample is the order of its slices', () => {
	const plain = partForm('$breaks: s("breaks165").slice(16, "0 3 [2 2]").gain(.2)\n', 0);
	assert.equal(plain.form === 'plain' && `${plain.call} ${plain.literal.text}`, 'n 0 3 [2 2]');
	const clips = partForm('const B = { Main: "0 1", Chop: "2 ~" }\n$breaks: s("breaks165").splice(8, "<Main@4 Chop@4>".pickRestart(B))\n', 0);
	assert.deepEqual(clips.form === 'clips' && clips.clips.clips.map(({ key, literal }) => `${key} ${literal?.text}`), ['Main 0 1', 'Chop 2 ~']);
	// The sound picks the clips, or is a pattern of its own.
	const sounds = partForm('const B = { A: "breaks165" }\n$breaks: s("<A@4>".pickRestart(B)).slice(8, "0 1")\n', 0);
	assert.equal(sounds.form === 'clips' && sounds.clips.call, 's');
	const pattern = partForm('$breaks: s("<breaks165 breaks152>").slice(8, "0 1")\n', 0);
	assert.equal(pattern.form === 'plain' && pattern.literal.text, '<breaks165 breaks152>');
});
