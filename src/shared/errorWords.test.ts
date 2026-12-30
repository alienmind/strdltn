import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSong } from './ast.ts';
import { explainError } from './errorWords.ts';

const words = (code: string): string => {
	try {
		parseSong(code);
		return 'parses';
	} catch (error) {
		return explainError(code, error as { message: string; pos: number }).message;
	}
};

test('a bracket that is not closed is named with its own line', () => {
	assert.equal(words('// @title A\n$a: s("bd"\n$b: s("hh")\n'), 'Line 2: the ( is not closed');
	assert.equal(words('$a: stack(s("a"), s("b")\n\n$b: s("c")'), 'Line 1: the ( is not closed');
	assert.equal(words('$a: s("bd").gain(\n'), 'Line 1: the ( is not closed');
	assert.equal(words('$a: seq([1, 2)\n'), 'Line 1: the [ is not closed');
	// Brackets in a string and in a comment are text.
	assert.equal(words('// (\n$a: s("[bd").gain((1)\n$b: s("c")'), 'Line 2: the ( is not closed');
});

test('a bracket too many, a quote and a missing sign', () => {
	assert.equal(words('$a: s("bd"))\n'), 'Line 1: there is one ) too many');
	assert.equal(words('$a: s("a")\n$b: s("bd)\n'), 'Line 2: the " is not closed');
	assert.equal(words('$a: s("bd") s("hh")'), 'Line 1: a comma, a dot or an operator is missing before s');
	assert.equal(words('const A = {\n a: "x"\n b: "y"\n}'), 'Line 3: a comma, a dot or an operator is missing before b');
});

test('the place is the bracket, and other messages stay', () => {
	const code = '$a: s("bd"\n$b: s("hh")\n';
	assert.deepEqual(explainError(code, { message: 'Unexpected token (2:2)', pos: 11 }).place, { from: 5, to: 6 });
	assert.equal(explainError('$: s("bd").gain(vol)', { message: 'vol is not defined' }).message, 'vol is not defined');
	assert.equal(explainError('$: s("bd").gain(vol)', { message: 'vol is not defined' }).place?.from, 16);
});
