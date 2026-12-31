import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nameHead, songNames } from './songNames.ts';

const heads = (text: string) => songNames(text).map(nameHead);

test('constants and functions at the top of the song, with their parameters', () => {
	assert.deepEqual(heads('const BASS = "c2"\nlet n = 2\nconst bend = (f, p = [1, 2], ...rest) => f.add(p)\nconst cut = x => x.lpf(200)\nfunction kit(a, { b, c }) {}\n'), ['BASS', 'n', 'bend(f, p, ...rest)', 'cut(x)', 'kit(a, { b, c })']);
	assert.deepEqual(heads('const V = (1 + 2) * 3'), ['V']);
});

test('names inside a function, a string or a comment are not the song\'s', () => {
	assert.deepEqual(heads('// const A = 1\nconst B = `\nconst C = 2\n`\nconst f = () => {\n\tconst D = 1\n}\n'), ['B', 'f()']);
});

test('a song that is half typed still has its names, and each says its line', () => {
	const [, bend] = songNames('const A = 1\nconst bend = (f) => f.fast(2)\n$a: note("c").bend(');
	assert.equal(bend!.description, 'Line 2 of this song: const bend = (f) => f.fast(2)');
	assert.equal(bend!.from, 18);
});
