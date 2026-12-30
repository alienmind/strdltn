import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ARRANGED_LENGTH, parseArrangement } from './controls.ts';
import { songLengthEdits } from './songLength.ts';

function lengthen(code: string, bars: number): string {
	const result = songLengthEdits(code, bars);
	if ('refused' in result) throw new Error(result.refused);
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const clipSong = [
	'// @title Clips',
	'const BASS = { A: "c2 eb2", B: "g2" }',
	'const KICK = { M: "bd*4" }',
	'$bass: note("<A@4 B@8 ~@4>".pickRestart(BASS)).lpf(arrange([8, saw.range(200, 1000).slow(8)], [8, "1000"])/*auto slider(500, 200, 1000)*/)',
	'$kick: s("<~@4 M@12>".pickRestart(KICK)).gain(GAIN/*auto off arrange([16, "0.8"])*/)',
	'',
].join('\n');

test('a song in clip form gets longer: every selector padded with a rest, every curve holds its last value', () => {
	const out = lengthen(clipSong, 20);
	assert.match(out, /note\("<A@4 B@8 ~@8>"\.pickRestart\(BASS\)\)/);
	assert.match(out, /s\("<~@4 M@12 ~@4>"\.pickRestart\(KICK\)\)/);
	assert.match(out, /lpf\(arrange\(\[8, saw\.range\(200, 1000\)\.slow\(8\)\], \[12, "1000"\]\)\/\*auto slider\(500, 200, 1000\)\*\/\)/);
	assert.match(out, /gain\(GAIN\/\*auto off arrange\(\[20, "0\.8"\]\)\*\/\)/);
	assert.ok(!out.includes('@length'), 'a song in clip form needs no header');
	assert.equal(parseArrangement(out).lengthCycles, 20);
});

test('a song in clip form gets shorter: a run crossing the end is cut, a ramp crossing it stops at its value there', () => {
	const out = lengthen(clipSong, 6);
	assert.match(out, /"<A@4 B@2>"/);
	assert.match(out, /"<~@4 M@2>"/);
	assert.match(out, /arrange\(\[6, saw\.range\(200, 800\)\.slow\(6\)\]\)\/\*auto slider/);
	assert.match(out, /arrange\(\[6, "0\.8"\]\)\*\//);
	assert.equal(parseArrangement(out).lengthCycles, 6);
});

test('a selector that loops inside the song is written out to the old end before the song gets longer', () => {
	const song = 'const A = { X: "bd" }\n$kick: s("<X@2 ~@2>".pickRestart(A))\n$hat: s("<X@8>".pickRestart(A))\n';
	assert.match(lengthen(song, 12), /"<X@2 ~@2 X@2 ~@6>"/);
	assert.match(lengthen(song, 6), /"<X@2 ~@2 X@2>"/);
});

test('the same length writes nothing', () => {
	assert.deepEqual(songLengthEdits(clipSong, 16), { edits: [] });
});

test('a // @length header gets the new number', () => {
	const code = '// @title Loop\n// @length 32\n$kick: s("bd*4")\n';
	assert.equal(lengthen(code, 48), '// @title Loop\n// @length 48\n$kick: s("bd*4")\n');
});

test('a song with no length gets a // @length header after its leading comments', () => {
	assert.equal(lengthen('// @title Loop\n// by me\n$kick: s("bd*4")\n', 24), '// @title Loop\n// by me\n// @length 24\n$kick: s("bd*4")\n');
	assert.equal(lengthen('$kick: s("bd*4")\n', 8), '// @length 8\n$kick: s("bd*4")\n');
});

test('a song arranged with arrange() is left to its code, and a length must be a whole number of bars', () => {
	assert.deepEqual(songLengthEdits('$a: arrange([8, s("bd*4")], [8, s("hh*8")])\n', 32), { refused: ARRANGED_LENGTH });
	assert.ok('refused' in songLengthEdits(clipSong, 0));
	assert.ok('refused' in songLengthEdits(clipSong, 12.5));
	assert.ok('refused' in songLengthEdits('$a: s("bd*4"', 12));
});

for (const [file, bars] of [['workspace/demo.strudel', 8], ['stress/sea-of-souls.strudel', 104]] as const) {
	test(`${file}: its own length writes nothing, a longer one pads every part`, () => {
		const song = readFileSync(new URL(`../test/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
		assert.equal(parseArrangement(song).lengthCycles, bars);
		assert.deepEqual(songLengthEdits(song, bars), { edits: [] });
		const longer = lengthen(song, bars + 8);
		assert.equal(parseArrangement(longer).lengthCycles, bars + 8);
		assert.equal(parseArrangement(lengthen(longer, bars)).lengthCycles, bars);
	});
}
