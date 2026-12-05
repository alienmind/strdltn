import assert from 'node:assert/strict';
import test from 'node:test';
import type { FunctionDoc } from './catalog.ts';
import { findFunction, helpMarkdown, inStringOrComment, signature, wordAt } from './functionHelp.ts';

const lpf: FunctionDoc = {
	name: 'lpf',
	synonyms: ['cutoff', 'ctf', 'lp'],
	description: 'Applies the cutoff frequency of the low-pass filter.',
	params: [{ name: 'frequency', type: 'number | Pattern', description: 'audible between 0 and 20000' }],
	example: 's("bd sd").lpf(800)',
	file: 'controls.mjs',
};

test('the word under the pointer, not a number', () => {
	const text = '$bass: note("c2").lpf(800)';
	assert.deepEqual(wordAt(text, text.indexOf('lpf') + 1), { name: 'lpf', from: 18, to: 21 });
	assert.equal(wordAt(text, text.indexOf('800') + 1), undefined);
	assert.equal(wordAt(text, text.indexOf('"')), undefined);
});

test('a word in a string or a comment is no function', () => {
	const text = 's("lpf bd") // lpf here\n.lpf(800) /* lpf */ .room(1)';
	assert.equal(inStringOrComment(text, text.indexOf('lpf')), true);
	assert.equal(inStringOrComment(text, text.indexOf('lpf here')), true);
	assert.equal(inStringOrComment(text, text.indexOf('.lpf') + 1), false);
	assert.equal(inStringOrComment(text, text.indexOf('/* lpf') + 3), true);
	assert.equal(inStringOrComment(text, text.indexOf('room')), false);
});

test('a synonym finds the function, and the help has the call, the parameters and the example', () => {
	assert.equal(findFunction([lpf], 'cutoff'), lpf);
	assert.equal(findFunction([lpf], 'nope'), undefined);
	assert.equal(signature(lpf), 'lpf(frequency)');
	const md = helpMarkdown(lpf, 'cutoff');
	assert.match(md, /```js\nlpf\(frequency\)\n```/);
	assert.match(md, /Also: `lpf`, `ctf`, `lp`/);
	assert.match(md, /- `frequency` \*number \| Pattern\*: audible between 0 and 20000/);
	assert.match(md, /Example:\n```js\ns\("bd sd"\)\.lpf\(800\)\n```/);
});

test('an empty entry of a synonym gives way to the function that names it', () => {
	const empty = { name: 'cutoff', description: '' };
	assert.equal(findFunction([empty, lpf], 'cutoff'), lpf);
	assert.equal(findFunction([empty], 'cutoff'), empty);
});
