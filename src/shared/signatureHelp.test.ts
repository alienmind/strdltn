import assert from 'node:assert/strict';
import test from 'node:test';
import type { FunctionDoc } from './catalog.ts';
import { activeParam, callAt, completeFunctions, completionAt, signatureParts } from './signatureHelp.ts';

/** The text with `|` taken out, and where it was. */
function at(marked: string): [string, number] {
	const offset = marked.indexOf('|');
	return [marked.slice(0, offset) + marked.slice(offset + 1), offset];
}
const call = (marked: string) => callAt(...at(marked));
const completion = (marked: string) => completionAt(...at(marked));

const doc = (name: string, synonyms: string[] = [], params: string[] = []): FunctionDoc => ({
	name,
	synonyms,
	description: `${name} does a thing.`,
	params: params.map((p) => ({ name: p, type: 'number', description: `the ${p}` })),
});

test('a method call and a bare call, with the argument by commas', () => {
	assert.deepEqual(call('$: s("bd").lpf(|'), { name: 'lpf', from: 11, open: 14, argument: 0, method: true });
	assert.deepEqual(call('note(|'), { name: 'note', from: 0, open: 4, argument: 0, method: false });
	assert.equal(call('$: s("bd").delay(.4, |')?.argument, 1);
	assert.equal(call('x.delay(.4, .2, |)')?.argument, 2);
});

test('commas inside strings, template literals, brackets and nested calls do not count', () => {
	assert.equal(call('stack("a, b", |')?.argument, 1);
	assert.equal(call("stack('a, b', |")?.argument, 1);
	assert.equal(call('stack(`a,\nb`, |')?.argument, 1);
	assert.equal(call('arrange([4, a], |')?.argument, 1);
	assert.equal(call('stack({ a: 1, b: 2 }, |')?.argument, 1);
	assert.equal(call('stack(note("c").lpf(1, 2), |')?.argument, 1);
});

test('the innermost call wins, and a bracket inside a call is looked through', () => {
	assert.equal(call('stack(note("c").lpf(|')?.name, 'lpf');
	assert.deepEqual(call('arrange([4, |'), { name: 'arrange', from: 0, open: 7, argument: 0, method: false });
	assert.equal(call('jux(x => x.add(|')?.name, 'add');
	assert.equal(call('note((1 + |')?.name, 'note');
});

test('a string argument still has its call', () => {
	assert.equal(call('s("bd |')?.name, 's');
	assert.equal(call('s("bd sd", "hh|")')?.argument, 1);
});

test('a comment has no call, and a call in a comment is none', () => {
	assert.equal(call('lpf(// here |'), undefined);
	assert.equal(call('// lpf(|'), undefined);
	assert.equal(call('lpf(/* a, b */ |')?.argument, 0);
	assert.equal(call('/* lpf( */ |'), undefined);
});

test('a call split over lines', () => {
	assert.deepEqual(call('$: note("c")\n  .lpf(\n    800,\n    |'), { name: 'lpf', from: 16, open: 19, argument: 1, method: true });
});

test('a closed call is left, and keywords are no call', () => {
	assert.equal(call('lpf(800)|'), undefined);
	assert.equal(call('note("c").lpf(800) |'), undefined);
	assert.equal(call('if (|'), undefined);
});

test('the signature knows where each parameter is', () => {
	const parts = signatureParts(doc('delay', [], ['level', 'time']));
	assert.equal(parts.label, 'delay(level, time)');
	assert.deepEqual(parts.params.map((p) => parts.label.slice(p.from, p.to)), ['level', 'time']);
	assert.equal(activeParam(doc('delay', [], ['level']), 0), 0);
	assert.equal(activeParam(doc('delay', [], ['level']), 1), undefined);
});

test('a name is completed after a dot or where an expression starts', () => {
	assert.deepEqual(completion('note("c").lp|'), { from: 10, prefix: 'lp', method: true });
	assert.deepEqual(completion('note("c").|'), { from: 10, prefix: '', method: true });
	assert.deepEqual(completion('$: no|'), { from: 3, prefix: 'no', method: false });
	assert.deepEqual(completion('no|'), { from: 0, prefix: 'no', method: false });
	assert.deepEqual(completion('stack(no|'), { from: 6, prefix: 'no', method: false });
	assert.deepEqual(completion('note("c")\n  .l|'), { from: 13, prefix: 'l', method: true });
	assert.deepEqual(completion('pat2.l|'), { from: 5, prefix: 'l', method: true });
});

test('no completion in a string, a comment, a number, or right after a value', () => {
	assert.equal(completion('s("bd|'), undefined);
	assert.equal(completion('// no|'), undefined);
	assert.equal(completion('delay(.|'), undefined);
	assert.equal(completion('delay(0.|'), undefined);
	assert.equal(completion('lpf(80|'), undefined);
	assert.equal(completion('note("c") n|'), undefined);
});

test('completion ranks an exact name, then names, then synonyms', () => {
	const docs = [doc('lpf', ['cutoff', 'lp']), doc('lpq', ['resonance']), doc('lpenv', ['lpe']), doc('_hidden')];
	assert.deepEqual(completeFunctions(docs, 'lp').map((c) => c.label), ['lp', 'lpenv', 'lpf', 'lpq', 'lpe']);
	assert.deepEqual(completeFunctions(docs, 'lpe').map((c) => c.label), ['lpe', 'lpenv']);
	assert.deepEqual(completeFunctions(docs, 'CUT').map((c) => [c.label, c.doc.name, c.synonym]), [['cutoff', 'lpf', true]]);
	assert.equal(completeFunctions(docs, '').length, 7);
	assert.equal(completeFunctions(docs, '_').length, 0);
});
