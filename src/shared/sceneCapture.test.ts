import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Lane } from './arrangement.ts';
import { sceneCapture } from './sceneCapture.ts';

const sections = [
	{ label: 'A', start: 0, cycles: 4 },
	{ label: 'B', start: 4, cycles: 8 },
	{ label: 'C', start: 12, cycles: 4 },
];
const lane = (chain: number, more: Partial<Lane> = {}) => ({ chain, form: 'clips', ...more }) as Lane;

test('a captured scene has the clip of each part from the scene it plays in', () => {
	const scene = sceneCapture([0, 2, -1, 0], 1, { lanes: [lane(0), lane(1), lane(2), lane(3, { generated: true })], sections });
	assert.deepEqual(scene, {
		bars: 8,
		gestures: [
			{ chain: 0, part: 0, gesture: { op: 'place', start: 0, bars: 4, to: 12, newBars: 8 } },
			// Scene C has moved behind the new one.
			{ chain: 1, part: 1, gesture: { op: 'place', start: 20, bars: 4, to: 12, newBars: 8 } },
		],
	});
	const silent = sceneCapture([-1, -1], 0, { lanes: [lane(0), lane(1, { form: 'plain' })], sections });
	assert.deepEqual(silent?.gestures, [{ chain: 1, part: 1, gesture: { op: 'delete', start: 4, bars: 4 } }], 'one string would play on there');
	assert.equal(sceneCapture([0], 3, { lanes: [lane(0)], sections }), undefined);
});
