import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogItem } from '../catalog.ts';
import { rackValueEdits } from './edits.ts';
import { readRack } from './read.ts';
import { oneSound, sampleOfPart, samplerMarks } from './sampler.ts';

const rack = (code: string) => readRack(code, 0)!;
const sampler = (code: string) => rack(code).cards.find((c) => c.kind === 'begin')!;

const sound = (name: string, urls?: string[], soundType = 'sample'): CatalogItem => ({ id: `sound:${name}`, kind: 'sound', label: name, category: 'samples', place: 'builtin', group: '', tags: [], text: name, sound: name, soundType, ...(urls ? { urls } : {}) });
const ITEMS = [sound('bd', ['bd0.wav', 'bd1.wav', 'bd2.wav']), sound('RolandTR909_bd', ['909bd.wav']), sound('sawtooth', undefined, 'synth'), sound('piano', ['p.mp3'])];

test('begin, end, speed, the loop, clip and cut are one Sampler card in the Source', () => {
	const card = sampler('$a: s("bd").begin(.25).end(.75).speed(-1).loop(1).loopb(.3).clip(2).cut(1)\n');
	assert.equal(card.title, 'Sampler');
	assert.equal(card.section, 'source');
	assert.deepEqual(card.params.map((p) => [p.name, p.value]), [['begin', 0.25], ['end', 0.75], ['speed', -1], ['loop', 1], ['loopBegin', 0.3], ['clip', 2], ['cut', 1]]);
	// Begin, end and speed show before the code writes them.
	assert.deepEqual(sampler('$a: s("bd").clip(1)\n').params.map((p) => [p.name, p.kind]), [['begin', 'missing'], ['end', 'missing'], ['speed', 'missing'], ['clip', 'literal']]);
});

test('a handle let go writes its number in place, or as a new call', () => {
	const song = '$a: s("bd").begin(.25)\n';
	const write = (param: string, value: number) => {
		const result = rackValueEdits(song, 0, [{ card: 'begin', param, value }]);
		assert.ok('edits' in result);
		let out = song;
		for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
		return out;
	};
	assert.equal(write('begin', 0.4), '$a: s("bd").begin(0.4)\n');
	assert.equal(write('end', 0.8), '$a: s("bd").begin(.25).end(0.8)\n');
});

test('the marks are the code\'s, with the loop from 0 to 1 when it loops and a pattern locked', () => {
	assert.deepEqual(samplerMarks(sampler('$a: s("bd").begin(.1)\n')), { marks: { begin: 0.1, end: 1 }, locked: [], loop: false, backwards: false });
	assert.equal(samplerMarks(sampler('$a: s("bd").begin(.7).speed(-1)\n')).backwards, true);
	assert.equal(samplerMarks(sampler('$a: s("bd").begin(.7).speed("<1 -1>")\n')).backwards, false);
	assert.deepEqual(samplerMarks(sampler('$a: s("bd").loop(1).loopEnd(.5)\n')).marks, { begin: 0, end: 1, loopBegin: 0, loopEnd: 0.5 });
	const locked = samplerMarks(sampler('$a: s("bd").begin("<0 .5>").end(.9)\n'));
	assert.deepEqual(locked.locked, ['begin']);
	assert.equal(locked.marks.begin, 0);
});

test('one sound is a name with its number, a pattern is not one sound', () => {
	assert.deepEqual(oneSound('"bd:3"'), { name: 'bd', n: 3 });
	assert.deepEqual(oneSound("'RolandTR909_bd'"), { name: 'RolandTR909_bd' });
	assert.equal(oneSound('"bd sd"'), undefined);
	assert.equal(oneSound('"<bd sd>"'), undefined);
	assert.equal(oneSound('SOUND'), undefined);
});

test('the sample file of a part: its s, its bank and its number, wrapping', () => {
	assert.deepEqual(sampleOfPart(rack('$a: s("bd:1").begin(.1)\n'), ITEMS), { sound: 'bd', url: 'bd1.wav' });
	assert.deepEqual(sampleOfPart(rack('$a: s("bd").n(4).begin(.1)\n'), ITEMS), { sound: 'bd', url: 'bd1.wav' });
	assert.deepEqual(sampleOfPart(rack('$a: s("bd").bank("rolandtr909").end(.5)\n'), ITEMS), { sound: 'rolandtr909_bd', url: '909bd.wav' });
	assert.deepEqual(sampleOfPart(rack('$a: note("c3 e3").s("piano").begin(.2)\n'), ITEMS), { sound: 'piano', url: 'p.mp3' });
	// No Sampler card: the file of the sound, and nothing for a sound without one.
	assert.deepEqual(sampleOfPart(rack('$a: note("c3").s("piano")\n'), ITEMS), { sound: 'piano', url: 'p.mp3' });
	assert.equal(sampleOfPart(rack('$a: note("c3").s("sawtooth")\n'), ITEMS), undefined);
});

test('a part that is not one sample file says why', () => {
	const reason = (code: string) => {
		const ref = sampleOfPart(rack(code), ITEMS);
		return ref && 'reason' in ref ? ref.reason : '';
	};
	assert.match(reason('$a: note("c3").s("sawtooth").begin(.1)\n'), /synth/);
	assert.match(reason('$a: note("c3").begin(.1)\n'), /no sound/);
	assert.match(reason('$a: s("bd sd").begin(.1)\n'), /several sounds/);
	assert.match(reason('$a: s("nope").begin(.1)\n'), /not in the sound list/);
});
