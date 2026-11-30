import assert from 'node:assert/strict';
import test from 'node:test';
import { morphValues, sameValues, sliderText } from './macros.ts';

test('values are written as the faders write them, held to the range', () => {
	assert.equal(sliderText(0.6070000000000001, { min: 0, max: 1 }), '0.607');
	assert.equal(sliderText(5000, { min: 200, max: 4000, step: 1 }), '4000');
	assert.equal(sliderText(-1, { min: 0, max: 1 }), '0');
});

test('morph goes part of the way to a snapshot', () => {
	const base = { VOL: 0.8, CUT: 3000, OTHER: 1 };
	const target = { values: { VOL: 0.2, CUT: 1000 } };
	assert.deepEqual(morphValues(base, target, 0.5), { VOL: 0.5, CUT: 2000 });
	assert.deepEqual(morphValues(base, target, 1), { VOL: 0.2, CUT: 1000 });
	assert.deepEqual(morphValues(base, target, 0), { VOL: 0.8, CUT: 3000 });
	assert.ok(sameValues({ VOL: 0.5, CUT: 2000, OTHER: 3 }, { VOL: 0.5, CUT: 2000 }));
	assert.ok(!sameValues({ VOL: 0.51, CUT: 2000 }, { VOL: 0.5, CUT: 2000 }));
});
