import assert from 'node:assert/strict';
import test from 'node:test';
import { chainsInSight, chainsKey, spectrumLabels } from './sight.ts';

test('the same chains in another order give the same key', () => {
	assert.equal(chainsKey([3, 1, 2]), chainsKey(new Set([2, 3, 1])));
	assert.notEqual(chainsKey([1, 2]), chainsKey([1, 2, 3]));
	assert.equal(chainsKey([]), '');
	// Sorted as numbers, not as text.
	assert.equal(chainsKey([10, 9]), '9,10');
});

test('chains from the page are read only when they are whole numbers', () => {
	assert.deepEqual(chainsInSight([0, 2]), [0, 2]);
	assert.deepEqual(chainsInSight([]), []);
	assert.equal(chainsInSight(undefined), undefined);
	assert.equal(chainsInSight('0,2'), undefined);
	assert.equal(chainsInSight([0, '2']), undefined);
	assert.equal(chainsInSight([1.5]), undefined);
});

test('a Rack out of sight gets no label, so the engine sends nothing for it', () => {
	const label = (chain: number) => (chain === 4 ? undefined : `$p${chain}`);
	assert.deepEqual(spectrumLabels([0, 1, 2], [2, 0], label), ['$p0', '', '$p2']);
	assert.deepEqual(spectrumLabels([0, 1], [], label), ['', '']);
	// Without a list every Rack is asked for: the integration test's switch sends none.
	assert.deepEqual(spectrumLabels([0, 1], undefined, label), ['$p0', '$p1']);
	// A part without a label keeps its place.
	assert.deepEqual(spectrumLabels([4, 1], undefined, label), ['', '$p1']);
});
