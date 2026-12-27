import assert from 'node:assert/strict';
import test from 'node:test';
import { allOpen, foldTargets, withMapped } from './fadersSight.ts';
import { readChains } from './chains.ts';
import { chainsInRanges } from './selection.ts';
import { sightLabels } from './songParts.ts';

const song = 'setcps(0.5)\n// the lead\n$lead: note("c3 e3").s("sawtooth").gain(slider(0.5))\n$: s("hh*8")\n$bass: note("c1").s("square")\n  .lpf(400)\n$: s("bd*4")\n';
const model = (() => {
	const read = readChains(song);
	assert.ok(!('error' in read));
	return read;
})();
const at = (text: string) => song.indexOf(text);
const sightOf = (from: number, to = from) => chainsInRanges(model.chains, [{ from, to }]);

test('fadersSight: a cursor outside every part shows the Master alone', () => {
	assert.deepEqual(sightOf(at('setcps')), []);
	assert.deepEqual(sightOf(at('the lead')), []);
});

test('fadersSight: a cursor in a part shows its strip, on any line of the part', () => {
	assert.deepEqual(sightOf(at('e3')), [0]);
	assert.deepEqual(sightOf(at('.lpf')), [2]);
});

test('fadersSight: a selection over several parts, or the whole song, shows each of them', () => {
	assert.deepEqual(sightOf(at('hh'), at('.lpf')), [1, 2]);
	assert.deepEqual(sightOf(0, song.length), [0, 1, 2, 3]);
});

test('fadersSight: the engine meters the labels of the parts in sight, $#n for the n-th $:', () => {
	assert.deepEqual(sightLabels(model, [1, 2, 3]), ['$#0', '$bass', '$#1']);
	assert.deepEqual(sightLabels(model, []), []);
	assert.deepEqual(sightLabels(model, [9]), []);
});

test('fadersSight: Expand all and Collapse all act on the Master and the strips in sight', () => {
	const names = ['lead', 'hats', 'bass'];
	assert.deepEqual(foldTargets(names, [2], '@master'), ['@master', 'bass']);
	assert.deepEqual(foldTargets(names, [], '@master'), ['@master']);
});

test('fadersSight: all open counts the strips in sight only, and none in sight is not all open', () => {
	const names = ['lead', 'hats', 'bass'];
	assert.equal(allOpen(names, [2], new Set(['bass'])), true);
	assert.equal(allOpen(names, [0, 2], new Set(['bass'])), false);
	assert.equal(allOpen(names, [], new Set(['bass', '@master'])), false);
});

test('fadersSight: a part with a slider mapped to a MIDI knob is always in sight, as the Master', () => {
	const mapped = readChains('const CUT = slider(800, 100, 4000).knob(74)\n$kick: s("bd*4")\n$lead: note("c3").s("saw").lpf(CUT)\n$pad: note("c4").s("sine").gain(slider(0.5))\n');
	assert.ok(!('error' in mapped));
	assert.deepEqual(withMapped([], mapped.sliders, mapped.chains.length), [1]);
	assert.deepEqual(withMapped([2, 0], mapped.sliders, mapped.chains.length), [0, 1, 2]);
	assert.deepEqual(withMapped([0], model.sliders, model.chains.length), [0]);
});
