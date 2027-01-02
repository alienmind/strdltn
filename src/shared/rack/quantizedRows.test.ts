import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sequenceEdits, type SequenceChange } from './drums.ts';

const after = (sound: string, change: SequenceChange): string => {
	const code = `$d: s(${sound})`;
	const result = sequenceEdits(code, 0, undefined, change);
	assert.ok('edits' in result, JSON.stringify(result));
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
};

test('hits between the steps go to the nearest one', () => {
	assert.equal(after('"bd ~ ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~"', { quantize: 4 }), '$d: s("bd*2")');
	assert.equal(after('"bd*4"', { quantize: 16 }), '$d: s("bd*4")');
	assert.equal(after('"{bd ~ ~ bd ~ ~ ~ ~}%32"', { quantize: 16 }), '$d: s("{bd ~ ~ ~ bd ~ ~ ~}%32")');
});

test('a hit that moves takes its velocity along', () => {
	assert.equal(after('"bd ~ ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~".velocity("1 ~ ~ ~ ~ ~ ~ ~ ~ 0.5 ~ ~ ~ ~ ~ ~")', { quantize: 4 }), '$d: s("bd*2".velocity("1 0.5"))');
});

test('one sound alone, and the swing', () => {
	assert.equal(after('"bd ~ ~ ~ ~ ~ ~ bd, ~ ~ ~ ~ ~ ~ ~ sd"', { quantize: 4, only: 'bd' }), '$d: s("bd, ~ ~ ~ ~ ~ ~ ~ sd")');
	assert.equal(after('"hh*16"', { quantize: 16, swing: 0.2 }), '$d: s("hh*16".swingBy(0.2, 8))');
});

test('an emptied clip has no hit, and its sounds stay listed for their pads', () => {
	const code = after('"bd*4, ~ sd"', { empty: true });
	assert.match(code, /\/\/ @drums bd sd/);
	assert.match(code, /s\("~"\)/);
	assert.ok(!/bd\*4/.test(code));
});
