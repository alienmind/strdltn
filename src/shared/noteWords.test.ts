import assert from 'node:assert/strict';
import test from 'node:test';
import { translateNotes } from './noteWords.ts';

test('note names become the numbers that play the same, and the rhythm stays', () => {
	assert.equal(translateNotes('g#4@2 ~ ~', 'numbers'), '68@2 ~ ~');
	assert.equal(translateNotes('~@3 a4 [g#4 bb4]*2 <c e>!2', 'numbers'), '~@3 69 [68 70]*2 <48 52>!2');
	assert.equal(translateNotes('c3(3,8,2), e3?0.25', 'numbers'), '48(3,8,2), 52?0.25');
	assert.equal(translateNotes('68 a4', 'numbers'), '68 69');
});

test('numbers become names, and the numbers of the rhythm stay', () => {
	assert.equal(translateNotes('~@3 69 68@2 ~@3 68*2', 'names'), '~@3 a4 g#4@2 ~@3 g#4*2');
	assert.equal(translateNotes('48(3,8)', 'names'), 'c3(3,8)');
	// Degrees of a scale and sample numbers are no pitches.
	assert.equal(translateNotes('0 2 4 7', 'names'), undefined);
	assert.equal(translateNotes('60 0', 'names'), undefined);
});

test('only strings of notes change in a selection with quotes', () => {
	assert.equal(translateNotes('$b: note("c2 eb2").s("sawtooth").bank("a")', 'numbers'), '$b: note("36 39").s("sawtooth").bank("a")');
	assert.equal(translateNotes('note("<A2@4 B@8>".pickRestart({ A2: "g4" }))', 'numbers'), 'note("<A2@4 B@8>".pickRestart({ A2: "67" }))');
	assert.equal(translateNotes('{ A: "g4 ~", B: "bd sd" }', 'numbers'), '{ A: "67 ~", B: "bd sd" }');
});

test('no note, nothing to offer', () => {
	for (const text of ['', '~ ~', 'bd*4', 'note', '.gain(0.5)', 'sine c3']) assert.equal(translateNotes(text, 'numbers'), undefined, text);
});
