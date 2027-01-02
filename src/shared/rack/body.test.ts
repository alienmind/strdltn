// The Rack of the chain inside a function of the song.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { upstream } from '../../test/upstream.ts';
import type { Edits } from '../chains.ts';
import { bodyChain, callEdits, declaredFunctions, functionSignatures, runsOnce, SONG_FUNCTIONS } from '../songFunctions.ts';
import { distortTypeEdits } from './distortion.ts';
import { rackAddEdits, rackBypassEdits, rackLfoEdits, rackOrderEdits, rackPinEdits, rackRemoveEdits, rackSlopeEdits, rackTextEdits, rackValueEdits } from './edits.ts';
import { readRack } from './read.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
}
const refusal = (result: Edits) => ('refused' in result ? result.refused : undefined);
const ACID = bodyChain(0);
const SONG = `register('acid', (amount, pat) => pat.s("sawtooth").lpf(180).lpenv(amount).lpq(11))
$bass: note("c2*8").acid(4)
$lead: note("c4").acid(slider(2, 0, 8))
`;
const body = (code: string) => code.split('\n')[0];

test('the calls of a body are cards, without one for the pattern', () => {
	const rack = readRack(SONG, ACID);
	assert.equal(rack?.name, 'acid()');
	assert.deepEqual(rack?.cards.map((card) => [card.id, card.calls.map((call) => call.name)]), [['src0', ['s']], ['lpf', ['lpf', 'lpenv', 'lpq']]]);
	const params = rack?.cards[1]?.params ?? [];
	assert.deepEqual(params.map(({ name, kind, value, args, shared }) => [name, kind, value, args, shared]).slice(0, 3), [
		['lpf', 'literal', 180, undefined, { name: 'acid()', parts: 2 }],
		['lpq', 'literal', 11, undefined, { name: 'acid()', parts: 2 }],
		['lpenv', 'modulated', undefined, ['amount'], { name: 'acid()', parts: 2 }],
	]);
	assert.ok(rack?.cards.every((card) => card.bypassable || card.section === 'source'));
	assert.equal(readRack(SONG, bodyChain(1)), undefined, 'no such function');
});

test('a knob in a body writes the body; an argument is not written over', () => {
	assert.equal(body(apply(SONG, rackValueEdits(SONG, ACID, [{ card: 'lpf', param: 'lpf', value: 400 }]))), body(SONG)?.replace('180', '400'));
	assert.match(refusal(rackValueEdits(SONG, ACID, [{ card: 'lpf', param: 'lpenv', value: 1 }])) ?? '', /follows amount, an argument of acid\(\)/);
	assert.match(refusal(rackLfoEdits(SONG, ACID, { card: 'lpf', param: 'lpenv', lfo: { shape: 'sine', period: 4, min: 0, max: 1 } })) ?? '', /an argument/);
	const texts = `register('t', (wave, kind, slope, pat) => pat.s(wave).dist(1).disttype(kind).lpf(300).ftype(slope))\n$: note("c").t("saw", "fold", "24db")`;
	assert.match(refusal(rackTextEdits(texts, ACID, { card: 'src0', param: 's', value: 'sine' })) ?? '', /an argument/);
	assert.match(refusal(distortTypeEdits(texts, ACID, 'distort', 'fold')) ?? '', /an argument/);
	assert.match(refusal(rackSlopeEdits(texts, ACID, 'ladder')) ?? '', /an argument/);
});

test('every other edit of a part works in a body', () => {
	const off = apply(SONG, rackBypassEdits(SONG, ACID, 'lpf'));
	assert.equal(body(off), `register('acid', (amount, pat) => pat.s("sawtooth")/* .lpf(180).lpenv(amount).lpq(11) */)`);
	assert.equal(apply(off, rackBypassEdits(off, ACID, readRack(off, ACID)?.cards.find((card) => card.bypassed)?.id ?? '')), SONG);
	assert.equal(body(apply(SONG, rackRemoveEdits(SONG, ACID, 'lpf'))), `register('acid', (amount, pat) => pat.s("sawtooth"))`);
	assert.match(body(apply(SONG, rackAddEdits(SONG, ACID, 'delay'))) ?? '', /\.lpq\(11\)\.delay\(.*\)\)$/);
	assert.match(body(apply(SONG, rackSlopeEdits(SONG, ACID, '24db'))) ?? '', /\.ftype\('24db'\)\)$/);
	assert.match(body(apply(SONG, rackLfoEdits(SONG, ACID, { card: 'lpf', param: 'lpf', lfo: { shape: 'sine', period: 4, min: 200, max: 800 } }))) ?? '', /\.lpf\(sine\.slow\(4\)\.range\(200, 800\)\/\*lfo 180\*\/\)/);
	const order = `register('b', (pat) => { return pat.fast(2).rev() })\n$: s("bd").b()`;
	assert.match(apply(order, rackOrderEdits(order, ACID, ['p1', 'p0'])), /return pat\.rev\(\)\.fast\(2\) \}/);
});

test('a name of the song that an argument has too is the argument', () => {
	const code = `const pat = s("bd").room(1)\nconst CUT = slider(800, 20, 2000)\nconst LIST = "<1 2>"\nregister('a', (CUT, LIST, pat) => pat.lpf(CUT).gain(LIST))\n$: pat.a(1, 2)`;
	const params = readRack(code, ACID)?.cards.flatMap((card) => card.params).filter((param) => param.kind !== 'missing') ?? [];
	assert.deepEqual(params.map(({ name, kind, args, list }) => [name, kind, args, list]), [['gain', 'modulated', ['LIST'], undefined], ['lpf', 'modulated', ['CUT'], undefined]]);
	const inner = `register('a', (x, pat) => pat.off(1/8, x => x.gain(.5)).lpf(x * 100))\n$: s("bd").a(1)`;
	assert.deepEqual(declaredFunctions(inner)[0]?.body?.uses.map(({ from, to }) => inner.slice(from, to + 6)), ['x * 100'.slice(0, 7)]);
});

test('a function that is more than one chain has no cards', () => {
	for (const text of ['(d, x) => {\n  d = reify(d)\n  return x.clip(d)\n}', '(a, pat) => a', '({ a }, pat) => pat.gain(a)', 'helper']) assert.equal(readRack(`register('f', ${text})\n$: s("bd").f(1)`, ACID), undefined, text);
	assert.deepEqual(readRack(`register('f', (pat) => pat)\n$: s("bd").f()`, ACID)?.cards, []);
	assert.equal(readRack(`const f = register('f', function (pat) { return stack(pat, pat.fast(2)).lpf(300) })\n$: s("bd").f()`, ACID)?.cards[0]?.title, 'stack (2)');
});

test('a function is not put into itself, nor into one it uses', () => {
	const code = `register('a', (pat) => pat.rev())\nregister('b', (pat) => pat.a())\n$: s("bd").b()`;
	assert.match(refusal(callEdits(code, ACID, 'a', [])) ?? '', /call itself/);
	assert.match(refusal(callEdits(code, ACID, 'b', [])) ?? '', /b\(\) uses a\(\)/);
	assert.match(apply(code, callEdits(code, bodyChain(1), 'a', [])), /pat\.a\(\)\.a\(\)\)/);
	const kinds = (chain: number) => readRack(code, chain, functionSignatures(declaredFunctions(code), SONG_FUNCTIONS))?.addable.map(({ kind }) => kind);
	assert.ok(!kinds(ACID)?.includes('a()') && kinds(ACID)?.includes('b()'));
});

test('a call that is switched off in a body still counts as one', () => {
	const code = `register('a', (pat) => pat.rev())\nregister('b', (pat) => pat.gain(1)/* .a() */)\n$: s("bd").b()`;
	assert.deepEqual(declaredFunctions(code)[0]?.users, ['b()']);
});

/** A slider as the engine has it (`Sliders` of src/engine/stage.ts): its number at evaluation, read at each query. */
test('upstream: a slider inside a function moves only while every call gives plain numbers', async () => {
	const { core } = await upstream();
	const values = new Map<string, number>();
	const slider = (id: string, value: number) => {
		values.set(id, value);
		return core.ref(() => values.get(id));
	};
	core.register('bodytest', (_amount: unknown, pat: { lpf(value: unknown): unknown }) => pat.lpf(slider('cut', 800)));
	const heard = (amount: unknown): number => {
		const pattern = core.note(60).bodytest(amount);
		values.set('cut', 300);
		return pattern.queryArc(0, 1)[0].value.cutoff;
	};
	assert.equal(heard(1), 300, 'the hand is heard');
	assert.equal(heard(core.ref(() => 1)), 800, 'the function ran again and the slider with it');
});

test('a slider in a body is live, and can be made, only where the function runs once', () => {
	const code = (arg: string) => `register('a', (x, pat) => pat.lpf(slider(800, 20, 2000)).lpq(x))\n$one: s("bd").a(${arg})\n$two: s("bd").a(2)`;
	const slider = (text: string) => readRack(text, ACID)?.cards[0]?.params[0];
	assert.deepEqual([slider(code('1'))?.kind, slider(code('1'))?.slider], ['slider', 0]);
	const again = slider(code('"<1 2>"'));
	assert.deepEqual([again?.kind, again?.slider], ['slider', undefined]);
	assert.match(apply(code('"<1 2>"'), rackValueEdits(code('"<1 2>"'), ACID, [{ card: 'lpf', param: 'lpf', value: 500 }])), /slider\(500, 20, 2000\)/);
	assert.match(refusal(rackPinEdits(SONG, ACID, 'lpf', 'lpf')) ?? '', /would not move the sound/);
	assert.match(apply(SONG.replace('slider(2, 0, 8)', '2'), rackPinEdits(SONG.replace('slider(2, 0, 8)', '2'), ACID, 'lpf', 'lpf')), /\.lpf\(slider\(180, 20, 20000, 1\)\)/);
	const through = (call: string) => `register('a', (pat) => pat.gain(1))\nregister('b', (x, pat) => pat.a())\n$: s("bd").${call}`;
	assert.ok(runsOnce(through('b(1)'), 'a'));
	assert.ok(!runsOnce(through('b("1 2")'), 'a'));
	assert.ok(!runsOnce(through('sometimes(x => x.a())'), 'a'));
	assert.ok(!runsOnce(through('sometimes(a)'), 'a'));
});
