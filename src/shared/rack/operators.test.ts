import assert from 'node:assert/strict';
import test from 'node:test';
import { claimOf } from './components/index.ts';
import { depthsOf, OPERATOR_CALLS, wiresOf } from './operators.ts';
import { KNOWN } from './ranges.ts';

test('an operator goes into the one before it, a pair where it says', () => {
	assert.deepEqual(wiresOf([['fmi2', 3], ['fmh2', 5], ['fmi31', 1], ['fmi22', 0.5], ['fmi4', 0]], 2), [
		{ from: 1, to: 0, index: 2 },
		{ from: 2, to: 1, index: 3 },
		{ from: 3, to: 1, index: 1 },
		{ from: 2, to: 2, index: 0.5 },
	]);
});

test('an operator stands as many columns from the sound as it has wires to it', () => {
	assert.deepEqual([...depthsOf(wiresOf([['fmi2', 1], ['fmi31', 1]], 1))], [[0, 0], [1, 1], [2, 2], [3, 2]]);
	assert.equal(depthsOf(wiresOf([['fmi5', 1]], 1)).get(5), 2, 'not heard: past the last column');
});

test('every operator control has a knob and a card, and operator 1 is the FM card', () => {
	for (const call of OPERATOR_CALLS) assert.ok(KNOWN[call]?.[0] && claimOf(call, undefined)?.card.kind === 'fmops', call);
	assert.equal(claimOf('fm1', undefined)?.param, 'fmi');
	assert.equal(claimOf('fm13', undefined)?.param, 'fmi13');
});
