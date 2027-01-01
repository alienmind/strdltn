import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import { COMPONENTS } from './components/index.ts';
import { rackAddEdits, rackOrderEdits, rackPinEdits, rackValueEdits } from './edits.ts';
import { KNOWN } from './ranges.ts';
import { readRack } from './read.ts';
import type { Signature } from './types.ts';
import { must } from '../must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

/** A small reference as upstream might write it, with functions this repo has never heard of. */
const SIGNATURES: Signature[] = [
	{ name: 'lpf', synonyms: ['cutoff', 'ctf', 'lp', 'lowcut'], params: [{ name: 'frequency', type: 'number | Pattern', description: 'audible between 0 and 20000' }], file: 'controls.mjs' },
	{ name: 'wobble', params: [{ name: 'rate', type: 'number | Pattern', description: 'between 0 and 8' }, { name: 'depth', type: 'number', description: 'between 0 and 1' }], file: 'controls.mjs' },
	{ name: 'wiggle', params: [{ name: 'shape', type: 'string | Pattern', description: 'the name of a shape' }], file: 'controls.mjs' },
	{ name: 'glow', params: [{ name: 'amount', type: 'number | Pattern', description: 'from 0 to 1' }], file: 'controls.mjs' },
	{ name: 'zap', params: [{ name: 'times', type: 'number', description: 'how many times' }], file: 'pattern.mjs' },
	{ name: 'rev', file: 'pattern.mjs' },
];

const card = (code: string, title: string) => readRack(code, 0, SIGNATURES)!.cards.find((c) => c.title === title)!;

test('a documented function the Rack does not know is a card with one knob per numeric argument', () => {
	const song = '$a: s("bd").wobble(2, .5)\n';
	const wobble = card(song, 'wobble');
	assert.equal(wobble.section, 'other');
	assert.deepEqual(wobble.params.map((p) => [p.name, p.label, p.kind, p.value, p.min, p.max]), [
		['wobble#0', 'rate', 'literal', 2, 0, 8],
		['wobble#1', 'depth', 'literal', 0.5, 0, 1],
	]);
	assert.equal(apply(song, rackValueEdits(song, 0, [{ card: wobble.id, param: 'wobble#1', value: 0.75 }], SIGNATURES)), song.replace('.5)', '0.75)'));
	assert.equal(apply(song, rackPinEdits(song, 0, wobble.id, 'wobble#0', SIGNATURES)), song.replace('(2,', '(slider(2, 0, 8),'));
});

test('a declared argument the code does not write yet is a knob that writes it as the next argument', () => {
	const song = '$a: s("bd").wobble(2)\n';
	const depth = must(card(song, 'wobble').params[1], 'params[1]');
	assert.deepEqual([depth.name, depth.kind], ['wobble#1', 'missing']);
	assert.equal(apply(song, rackValueEdits(song, 0, [{ card: 'o0', param: 'wobble#1', value: 0.4 }], SIGNATURES)), song.replace('wobble(2)', 'wobble(2, 0.4)'));
	// After a pattern argument the next one is not guessed at.
	assert.equal(card('$a: s("bd").wobble("<1 2>")\n', 'wobble').params.length, 1);
});

test('a documented string argument is a chip, a pattern for a number is modulated', () => {
	assert.deepEqual(card('$a: s("bd").wiggle("tri")\n', 'wiggle').params.map((p) => [p.label, p.kind, p.text]), [['shape', 'text', '"tri"']]);
	assert.equal(must(card('$a: s("bd").wobble(sine.range(1, 4), .5)\n', 'wobble').params[0], 'params[0]').kind, 'modulated');
});

test('a plain fraction is a number a knob can turn', () => {
	const song = '$a: s("bd").wobble(1/8, .5)\n';
	const rate = must(card(song, 'wobble').params[0], 'params[0]');
	assert.deepEqual([rate.kind, rate.value], ['literal', 0.125]);
	assert.equal(apply(song, rackValueEdits(song, 0, [{ card: 'o0', param: 'wobble#0', value: 0.5 }], SIGNATURES)), song.replace('1/8', '0.5'));
});

test('a function nobody documents (a registered one) shows its raw arguments', () => {
	const song = 'register("myfx", (a, b, pat) => pat)\n$a: s("bd").myfx(3, "up", x => x)\n';
	const myfx = readRack(song, 0, SIGNATURES)!.cards.find((c) => c.title === 'myfx')!;
	assert.equal(myfx.section, 'other');
	assert.deepEqual(myfx.params.map((p) => [p.label, p.kind, p.value ?? p.text, p.min, p.max]), [
		['Value', 'literal', 3, 0, 6],
		['arg 2', 'text', '"up"', 0, 1],
	]);
	assert.equal(myfx.bypassable, true);
});

test('a documented function of pattern.mjs is a pattern FX that can be reordered', () => {
	const song = '$a: s("bd").zap(3).fast(2)\n';
	const rack = readRack(song, 0, SIGNATURES)!;
	assert.deepEqual(rack.cards.filter((c) => c.section === 'pattern').map((c) => [c.id, c.title, c.params[0]?.step]), [
		['p0', 'zap', 1],
		['p1', 'fast', undefined],
	]);
	assert.equal(apply(song, rackOrderEdits(song, 0, ['p1', 'p0'], SIGNATURES)), '$a: s("bd").fast(2).zap(3)\n');
});

test('functions of the song change places among themselves, not with a pattern FX or a function we do not know', () => {
	const own: Signature[] = [...SIGNATURES, ...['acid', 'pump'].map((name): Signature => ({ name, file: 'song', params: [] }))];
	const song = '$a: s("bd").acid().zap(3).pump().myfx(3)\n';
	const cards = readRack(song, 0, own)!.cards;
	assert.deepEqual(cards.filter((c) => c.movable).map((c) => [c.id, c.title]), [['p0', 'zap'], ['o0', 'acid'], ['o1', 'pump']]);
	assert.equal(apply(song, rackOrderEdits(song, 0, ['o1', 'o0'], own)), '$a: s("bd").pump().zap(3).acid().myfx(3)\n');
	assert.ok('refused' in rackOrderEdits(song, 0, ['o1', 'p0'], own));
});

test('each component claims its calls and their aliases', () => {
	for (const component of COMPONENTS) {
		for (const spec of component.cards) {
			for (const name of [...spec.calls, ...Object.keys(spec.aliases ?? {})]) {
				const arg = KNOWN[spec.aliases?.[name] ?? name]?.[0]?.text ? '"a"' : '.5';
				const rack = readRack(`$a: s("bd").${name}(${arg})\n`, 0)!;
				assert.deepEqual(rack.cards.filter((c) => c.id !== 'source' && c.id !== 'src0').map((c) => c.kind), [spec.kind], `${name} of ${component.method}`);
			}
		}
	}
});

test('a synonym upstream gives a claimed call goes to its component', () => {
	const rack = readRack('$a: s("saw").lowcut(500).lpq(3)\n', 0, SIGNATURES)!;
	const lowpass = rack.cards.find((c) => c.kind === 'lpf')!;
	assert.deepEqual(lowpass.params.slice(0, 2).map((p) => [p.name, p.call, p.value]), [
		['lpf', 'lowcut', 500],
		['lpq', 'lpq', 3],
	]);
	assert.equal(must(rack.filter!.bands[0], 'bands[0]').freq, 500);
	// Without the reference it is an unknown call.
	assert.equal(readRack('$a: s("saw").lowcut(500)\n', 0)!.cards.find((c) => c.title === 'lowcut')!.section, 'other');
});

test('a placed control is a card titled by its call, in superdough order', () => {
	const rack = readRack('$a: s("bd").crush(8).room(.2).coarse(4).o(2)\n', 0)!;
	assert.deepEqual(rack.cards.map((c) => [c.id, c.title]), [
		['source', 's'],
		['coarse', 'coarse'],
		['crush', 'crush'],
		['room', 'Reverb'],
		['orbit', 'o'],
	]);
	assert.deepEqual(must(rack.cards[2], 'cards[2]').params.map((p) => [p.name, p.label, p.min, p.max]), [['crush#0', 'Bits', 1, 16]]);
	assert.equal(must(rack.cards[4], 'cards[4]').bypassable, false);
});

test('Add effect offers what the reference documents, and documented controls of one number', () => {
	const song = '$a: s("bd")\n';
	const addable = readRack(song, 0, SIGNATURES)!.addable.map((a) => a.kind);
	assert.ok(addable.includes('lpf') && addable.includes('glow') && addable.includes('rev'));
	// Not documented by this reference: not offered. Without a reference, everything known is.
	assert.ok(!addable.includes('coarse') && !addable.includes('wobble') && !addable.includes('fast'));
	assert.ok(readRack(song, 0)!.addable.some((a) => a.kind === 'coarse'));
	assert.equal(apply(song, rackAddEdits(song, 0, 'glow', undefined, SIGNATURES)), '$a: s("bd").glow(0)\n');
});
