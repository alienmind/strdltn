import assert from 'node:assert/strict';
import test from 'node:test';
import { readChains } from './chains.ts';
import { chainsInRanges, chosenChains, foundChains } from './selection.ts';

const song = 'setcps(0.5)\n$lead: note("c3 e3").s("sawtooth")\n$bass: note("c1").s("square")\n  .lpf(400)\n$drums: s("bd*4")\n';
const chains = (() => {
	const model = readChains(song);
	assert.ok(!('error' in model));
	return model.chains;
})();
const at = (text: string) => song.indexOf(text);

test('a cursor picks the part it stands in', () => {
	assert.deepEqual(chainsInRanges(chains, [{ from: at('e3'), to: at('e3') }]), [0]);
	assert.deepEqual(chainsInRanges(chains, [{ from: at('.lpf'), to: at('.lpf') }]), [1]);
});

test('a cursor outside every part picks none', () => {
	assert.deepEqual(chainsInRanges(chains, [{ from: 2, to: 2 }]), []);
});

test('a selection over several parts picks each, in the order of the song', () => {
	assert.deepEqual(chainsInRanges(chains, [{ from: at('drums'), to: at('e3') }]), [0, 1, 2]);
});

test('several selections add up without doubles', () => {
	assert.deepEqual(chainsInRanges(chains, [{ from: at('bd'), to: at('bd') }, { from: at('e3'), to: at('e3') }, { from: at('c3'), to: at('c3') }]), [0, 2]);
});

test('a chosen part is found at its place, else by its name, else at its place by number', () => {
	const parts = [{ name: 'lead' }, { name: 'bass' }, { name: 'drums' }];
	assert.deepEqual(chosenChains([{ name: 'bass', chain: 1 }], parts), [1]);
	// A part added above: the name moved down one.
	assert.deepEqual(chosenChains([{ name: 'lead', chain: 1 }], parts), [0]);
	// Renamed: the place is kept.
	assert.deepEqual(chosenChains([{ name: 'keys', chain: 2 }], parts), [2]);
});

test('chosen parts come in the order of the song, once, and the first part when none is found', () => {
	const parts = [{ name: 'lead' }, { name: 'bass' }];
	assert.deepEqual(chosenChains([{ name: 'bass', chain: 1 }, { name: 'lead', chain: 0 }, { name: 'bass', chain: 1 }], parts), [0, 1]);
	assert.deepEqual(chosenChains([{ name: 'gone', chain: 7 }], parts), [0]);
	assert.deepEqual(chosenChains([], []), []);
});

test('found parts are none when none is found: the Faders then show the Master alone', () => {
	const parts = [{ name: 'lead' }, { name: 'bass' }];
	assert.deepEqual(foundChains([{ name: 'gone', chain: 7 }], parts), []);
	assert.deepEqual(foundChains([{ name: 'bass', chain: 0 }], parts), [1]);
});
