import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clipGesture } from './clipEdit.ts';
import { keepScenes, parseArrangement } from './controls.ts';
import { partForms } from './partClips.ts';
import { sceneEdit } from './sceneEdit.ts';
import { listedScenes, scenesComment } from './scenes.ts';
import { songLengthEdits } from './songLength.ts';

const labels = (code: string) => parseArrangement(code).sections.map((s) => `${s.label}@${s.start}`);
const SONG = `const BASS = { A: "c2" }
const HATS = { A: "hh*8" }
$bass: note("<A@16>".pickRestart(BASS))
$hats: s("<~@8 A@8>".pickRestart(HATS))
`;

test('scenes listed in a comment are read, over one line or more', () => {
	assert.deepEqual(listedScenes('// INTRO 4, FINAL DROP 8 = 12 bars\n', 12)?.map((s) => [s.label, s.start, s.cycles]), [['INTRO', 0, 4], ['FINAL DROP', 4, 8]]);
	assert.equal(listedScenes('// INTRO 4,\n// DROP 8 = 12 bars\n', 12)?.length, 2);
	assert.equal(scenesComment([{ label: 'INTRO', start: 0, cycles: 4 }, { label: 'x (2)', start: 4, cycles: 8 }]), '// INTRO 4, S2 8 = 12 bars');
});

test('a list whose bars are not those of the clips is left alone', () => {
	assert.equal(listedScenes('// INTRO 4, DROP 8 = 12 bars\n', 16), undefined);
	assert.equal(listedScenes('// INTRO 4, DROP 8 = 16 bars\n', 16), undefined);
	assert.deepEqual(labels(`// INTRO 4, DROP 8 = 12 bars\n${SONG}`), ['S1@0', 'S2@8']);
});

test('a scene typed into the list of a song of loops counts, whatever the sum and the header still say', () => {
	const loops = '// @length 32\n// INTRO 16, KICK 16, DROP 8 = 32 bars\n$a: s("bd*4")\n';
	assert.deepEqual(labels(loops), ['INTRO@0', 'KICK@16', 'DROP@32']);
	assert.equal(parseArrangement(loops).lengthCycles, 40);
	const shorter = songLengthEdits(loops, 20);
	assert.ok('edits' in shorter);
	const code = [...shorter.edits].sort((a, b) => b.from - a.from).reduce((out, edit) => out.slice(0, edit.from) + edit.insert + out.slice(edit.to), loops);
	assert.equal(code, '// @length 20\n// INTRO 16, KICK 4 = 20 bars\n$a: s("bd*4")\n');
	const cut = clipGesture(loops, 0, { op: 'clear', key: 'A', start: 16, bars: 16 }, 40);
	assert.ok('code' in cut);
	assert.deepEqual(labels(cut.code), labels(loops));
	const second = sceneEdit(loops, { op: 'delete', first: 1, last: 1 });
	assert.ok('code' in second);
	assert.match(second.code, /^\/\/ @length 24\n\/\/ INTRO 16, DROP 8 = 24 bars\n/);
});

test('a clip taken out of a scene leaves the scenes as they were', () => {
	const cut = clipGesture(SONG, 1, { op: 'clear', key: 'A', start: 8, bars: 8 }, 16);
	assert.ok('code' in cut);
	assert.equal(parseArrangement(cut.code).sections.length, 1);
	const kept = keepScenes(SONG, cut.code);
	assert.match(kept, /\n\/\/ S1 8, S2 8 = 16 bars\n\$bass:/);
	assert.deepEqual(labels(kept), labels(SONG));
	assert.equal(keepScenes(kept, kept), kept);
});

test('the Session demo has its scenes by name, and every part is made of clips', () => {
	const code = readFileSync('content/demos/on-my-way-to-hell-session.strudel', 'utf8');
	assert.deepEqual(labels(code).slice(0, 4), ['INTRO@0', 'KICK@16', 'UPPER@32', 'BREAK@40']);
	assert.equal(parseArrangement(code).lengthCycles, 176);
	for (const form of partForms(code)) assert.ok(form.form === 'clips' && form.clips.total === 176);
	const plays = (bar: number) => partForms(code).filter((form) => form.form === 'clips' && form.clips.runs.some((run) => run.key && bar >= run.start && bar < run.start + run.bars)).length;
	assert.deepEqual([0, 16, 32, 40, 48].map(plays), [2, 3, 4, 5, 6]);
});

test('the filters of two parts, arranged over the song, do not name its scenes', () => {
	const sweeps = SONG.replace(/\$(bass|hats): .*/g, (line) => `${line}.lpf(arrange([12, "9000"], [4, saw.range(200, 900).slow(4)]))`);
	assert.deepEqual(labels(sweeps), ['9000@0', 'S2@12']);
	assert.deepEqual(labels(`// INTRO 8, DROP 8 = 16 bars\n${sweeps}`), ['INTRO@0', 'DROP@8']);
	assert.equal(parseArrangement(`// INTRO 8, DROP 8 = 16 bars\n${sweeps}`).lengthCycles, 16);
});
