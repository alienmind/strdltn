import assert from 'node:assert/strict';
import test from 'node:test';
import { readChains } from './chains.ts';
import { chainsInRanges } from './selection.ts';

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
