import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parseArrangement } from './controls.ts';
import { renameScene, sceneEdit, type SceneEdit, timeEdit, type TimeEdit } from './sceneEdit.ts';

const SONG = `// INTRO 4, DROP 8, OUTRO 4 = 16 bars
const BASS = { Low: "c2*4", High: "c3*4" }
const HATS = { Hats: "hh*8" }
$bass: note("<Low@4 High@8 ~@4>".pickRestart(BASS)).gain("<.2@4 .5@12>")
$hats: s("<Hats@16>".pickRestart(HATS)).pan("<0 1>")
$kick: s("bd*4").mask("<0@4 1@8 0@4>")
`;
const run = (code: string, edit: SceneEdit) => {
	const result = sceneEdit(code, edit);
	assert.ok('code' in result, JSON.stringify(result));
	return result;
};
const scenes = (code: string) => parseArrangement(code).sections.map(({ label, start, cycles }) => `${label} ${start} ${cycles}`).join(', ');

test('a scene again right after itself, in every part', () => {
	const { code } = run(SONG, { op: 'duplicate', first: 1, last: 1 });
	assert.equal(scenes(code), 'INTRO 0 4, DROP 4 8, DROP 12 8, OUTRO 20 4');
	assert.match(code, /<Low@4 High@8 High@8 ~@4>/);
	assert.match(code, /<Hats@24>/);
	assert.match(code, /mask\("<0@4 1@8 1@8 0@4>"\)/);
	assert.match(code, /gain\("<\.2@4 \.5@20>"\)/);
	assert.match(code, /pan\("<0 1>"\)/);
});

test('a song that only loops gets its first two scenes, which play the same', () => {
	const loop = '// @title New\n// @by\n\nsetcpm(120/4)\n\n$kick: s("bd*4")\n';
	const { code } = run(loop, { op: 'insert', first: 0, bars: 32 });
	assert.equal(scenes(code), 'S1 0 4, S2 4 4');
	assert.ok(code.endsWith('setcpm(120/4)\n\n$kick: s("bd*4")\n'));
	assert.equal(scenes(run(code, { op: 'insert', first: 1, bars: 4 }).code), 'S1 0 4, S2 4 4, S3 8 4');
	assert.equal(scenes(run(code, { op: 'length', first: 0, bars: 8 }).code), 'S1 0 8, S2 8 4');
});

test('the loop of a song without scenes becomes one scene, with a length or a name', () => {
	const loop = 'setcpm(120/4)\n\n$kick: s("bd*4")\n';
	const { code } = run(loop, { op: 'length', first: 0, bars: 16 });
	assert.equal(scenes(code), 'S1 0 16');
	assert.ok(code.endsWith(loop));
	const named = renameScene(code, 0, 'INTRO');
	assert.equal('code' in named && scenes(named.code), 'INTRO 0 16');
	assert.equal('code' in named && scenes(run(named.code, { op: 'duplicate', first: 0, last: 0 }).code), 'INTRO 0 16, INTRO 16 16');
	const first = renameScene(loop, 0, 'INTRO');
	assert.equal('code' in first && scenes(first.code), 'INTRO 0 4');
	assert.ok('refused' in sceneEdit(loop, { op: 'length', first: 0, bars: 0.5 }));
});

test('several scenes at once, and the last one', () => {
	assert.equal(scenes(run(SONG, { op: 'duplicate', first: 0, last: 1 }).code), 'INTRO 0 4, DROP 4 8, INTRO 12 4, DROP 16 8, OUTRO 24 4');
	assert.match(run(SONG, { op: 'duplicate', first: 2, last: 2 }).code, /<Low@4 High@8 ~@8>/);
});

test('a new scene is silent in the clips and masks, and a gain by scene goes on', () => {
	const { code } = run(SONG, { op: 'insert', first: 1, bars: 2 });
	assert.equal(scenes(code), 'INTRO 0 4, DROP 4 8, S4 12 2, OUTRO 14 4');
	assert.match(code, /<Low@4 High@8 ~@6>/);
	assert.match(code, /<Hats@12 ~@2 Hats@4>/);
	assert.match(code, /mask\("<0@4 1@8 0@2 0@4>"\)/);
	assert.match(code, /gain\("<\.2@4 \.5@14>"\)/);
	assert.match(run('$a: s("<0@4 1@4>".pickRestart(["bd", "sd"]))\n', { op: 'insert', first: 0, bars: 4 }).code, /<0@4 ~@4 1@4>/);
	const listed = run('$a: arrange([4, s("bd")], [4, s("sd")])\n', { op: 'insert', first: 0, bars: 4 }).code;
	assert.match(listed, /arrange\(\[4, s\("bd"\)\], \[4, silence\], \[4, s\("sd"\)\]\)/);
});

test('a scene taken out, but never the only one', () => {
	const { code } = run(SONG, { op: 'delete', first: 1, last: 1 });
	assert.equal(scenes(code), 'INTRO 0 4, OUTRO 4 4');
	assert.match(code, /<Low@4 ~@4>/);
	assert.match(code, /<Hats@8>/);
	assert.deepEqual(sceneEdit(SONG, { op: 'delete', first: 0, last: 2 }), { refused: 'a song keeps one scene' });
});

test('a scene made longer holds what plays at its end; shorter, its end is cut', () => {
	assert.match(run(SONG, { op: 'length', first: 0, bars: 6 }).code, /INTRO 6, DROP 8, OUTRO 4 = 18 bars[^]*<Low@6 High@8 ~@4>[^]*<Hats@18>[^]*<0@6 1@8 0@4>/);
	assert.match(run(SONG, { op: 'length', first: 1, bars: 2 }).code, /INTRO 4, DROP 2, OUTRO 4 = 10 bars[^]*<Low@4 High@2 ~@4>[^]*<Hats@10>/);
	assert.ok('refused' in sceneEdit(SONG, { op: 'length', first: 0, bars: 1.5 }));
	assert.equal(run(SONG, { op: 'length', first: 0, bars: 4 }).code, SONG);
});

test('a song arranged in one arrange() keeps the names of its sections', () => {
	const song = '$: arrange(\n\t[4, a], // Intro\n\t[8, stack(b, c)], // Drop\n\t[4, a] // End\n)\n';
	const { code } = run(song, { op: 'duplicate', first: 1, last: 1 });
	assert.match(code, /\[8, stack\(b, c\)\], \/\/ Drop\n\t\[8, stack\(b, c\)\], \/\/ Drop\n\t\[4, a\]/);
});

test('an automation curve moves with the scenes', () => {
	const song = SONG.replace('.gain("<.2@4 .5@12>")', '.gain(arrange([4, saw.range(0, 1).slow(4)], [12, "1"])/*auto VOL*/)').replace('const BASS', 'const VOL = slider(.5, 0, 1)\nconst BASS');
	assert.match(run(song, { op: 'duplicate', first: 0, last: 0 }).code, /arrange\(\[4, saw\.range\(0, 1\)\.slow\(4\)\], \[4, saw\.range\(0, 1\)\.slow\(4\)\], \[12, "1"\]\)/);
});

test('the Session demo: every scene can be duplicated, taken out and made longer', () => {
	const demo = readFileSync('content/demos/on-my-way-to-hell-session.strudel', 'utf8').replaceAll('\r\n', '\n');
	const { sections } = parseArrangement(demo);
	assert.equal(sections.length, 14);
	for (const [first, section] of sections.entries()) {
		const twice = run(demo, { op: 'duplicate', first, last: first });
		assert.equal(parseArrangement(twice.code).lengthCycles, 176 + section.cycles);
		assert.equal(run(twice.code, { op: 'delete', first: first + 1, last: first + 1 }).code.length > 0, true);
		assert.equal(scenes(run(twice.code, { op: 'delete', first: first + 1, last: first + 1 }).code), scenes(demo));
		run(demo, { op: 'length', first, bars: section.cycles + 4 });
	}
	// Its filter curve counts the 176 bars in code of its own.
	assert.ok(run(demo, { op: 'duplicate', first: 0, last: 0 }).counted > 0);
});

test('time commands: bars of all parts again, moved, taken out, and silence put in', () => {
	const at = (code: string, edit: TimeEdit) => {
		const result = timeEdit(code, edit);
		assert.ok('code' in result, JSON.stringify(result));
		return result.code;
	};
	const twice = at(SONG, { op: 'repeat', from: 2, to: 6, at: 6 });
	assert.equal(scenes(twice), 'INTRO 0 4, DROP 4 2, INTRO 6 2, DROP 8 8, OUTRO 16 4');
	assert.match(twice, /<Low@4 High@2 Low@2 High@2 High@6 ~@4>/);
	assert.match(twice, /<Hats@20>/);
	assert.equal(scenes(at(SONG, { op: 'repeat', from: 5, to: 7, at: 7 })), 'INTRO 0 4, DROP 4 10, OUTRO 14 4');
	const front = at(SONG, { op: 'repeat', from: 4, to: 8, at: 0 });
	assert.equal(scenes(front), 'DROP 0 4, INTRO 4 4, DROP 8 8, OUTRO 16 4');
	assert.match(front, /<High@4 Low@4 High@8 ~@4>/);
	const moved = at(SONG, { op: 'move', from: 4, to: 12, at: 0 });
	assert.equal(scenes(moved), 'DROP 0 8, INTRO 8 4, OUTRO 12 4');
	assert.match(moved, /<High@8 Low@4 ~@4>/);
	assert.match(moved, /mask\("<1@8 0@4 0@4>"\)/);
	assert.equal(scenes(at(SONG, { op: 'move', from: 0, to: 4, at: 16 })), 'DROP 0 8, OUTRO 8 4, INTRO 12 4');
	assert.equal(scenes(at(SONG, { op: 'remove', from: 2, to: 6 })), 'INTRO 0 2, DROP 2 6, OUTRO 8 4');
	assert.match(at(SONG, { op: 'remove', from: 2, to: 6 }), /<Low@2 High@6 ~@4>/);
	assert.equal(scenes(at(SONG, { op: 'silence', at: 6, bars: 2 })), 'INTRO 0 4, DROP 4 10, OUTRO 14 4');
	assert.match(at(SONG, { op: 'silence', at: 6, bars: 2 }), /<Low@4 High@2 ~@2 High@6 ~@4>/);
	assert.equal(scenes(at(SONG, { op: 'silence', at: 0, bars: 2 })), 'S4 0 2, INTRO 2 4, DROP 6 8, OUTRO 14 4');
	for (const edit of [{ op: 'remove', from: 0, to: 16 }, { op: 'remove', from: 4, to: 4 }, { op: 'repeat', from: 2, to: 20, at: 0 }, { op: 'silence', at: 2.5, bars: 1 }] as TimeEdit[]) assert.ok('refused' in timeEdit(SONG, edit));
});

test('a scene gets another name', () => {
	const named = renameScene(SONG, 1, 'BIG DROP');
	assert.equal('code' in named && scenes(named.code), 'INTRO 0 4, BIG DROP 4 8, OUTRO 12 4');
	assert.ok('refused' in renameScene(SONG, 1, 'no, thanks'));
	const unlisted = renameScene(SONG.slice(SONG.indexOf('\n') + 1), 0, 'START');
	assert.match('code' in unlisted ? scenes(unlisted.code) : unlisted.refused, /^START 0 4, /);
});

test('a scene made by one arrange() gets a name from a comment', () => {
	const song = '// @title New Track\n\nsetcpm(120/4)\n\n// $kick: s("bd*4")\nconst kick = s("bd*4")\n// @drums oh cp\n$kick: arrange([6, silence])\n';
	assert.equal(scenes(song), 'silence 0 6');
	const named = renameScene(song, 0, 'Intro');
	assert.ok('code' in named);
	assert.equal(scenes(named.code), 'Intro 0 6');
	assert.ok(named.code.startsWith('// @title New Track\n// Intro 6 = 6 bars\n\n'));
	assert.match(named.code, /\/\/ @drums oh cp\n\$kick/, 'the tags of the part stay on it');
	const again = renameScene(named.code, 0, 'Drop');
	assert.equal('code' in again && scenes(again.code), 'Drop 0 6');
	assert.equal('code' in again && again.code.match(/= 6 bars/g)?.length, 1);
	assert.equal(scenes(named.code.replace('[6, silence]', '[6, silence], [2, kick]')), 'silence 0 6, kick 6 2', 'a list of other bars names nothing');
});

test('a number of a sound that happens to be the old length is no count of bars', () => {
	const song = (call: string) => `// @length 12\n// S1 4, S2 8 = 12 bars\n$a: note("c3").s("sine").${call}`;
	const count = (call: string) => run(song(call), { op: 'duplicate', first: 0, last: 0 }).counted;
	assert.equal(count('penv(12)'), 0);
	assert.equal(count('gain(sine.slow(12))'), 1);
});
