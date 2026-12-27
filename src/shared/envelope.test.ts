import assert from 'node:assert/strict';
import test from 'node:test';
import { adsrOf, dragCorner, envelopeCorners, FILTER_ADSR, fittedScale, nearestCorner, SYNTH_ADSR } from './envelope.ts';
import { must } from './must.ts';

const scale = { attack: 2, decay: 2, release: 4 };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

test('nothing written plays the defaults; a stage written changes the others as superdough does', () => {
	assert.deepEqual(adsrOf({}, SYNTH_ADSR), SYNTH_ADSR);
	assert.deepEqual(adsrOf({}, FILTER_ADSR), FILTER_ADSR);
	// An attack alone holds at full level.
	assert.deepEqual(adsrOf({ attack: 0.2 }, SYNTH_ADSR), { attack: 0.2, decay: 0.001, sustain: 1, release: 0.01 });
	// A decay alone decays to silence.
	assert.deepEqual(adsrOf({ decay: 0.3 }, SYNTH_ADSR), { attack: 0.001, decay: 0.3, sustain: 0.001, release: 0.01 });
	assert.deepEqual(adsrOf({ release: 1 }, SYNTH_ADSR), { attack: 0.001, decay: 0.001, sustain: 1, release: 1 });
	assert.equal(adsrOf({ sustain: 3 }, SYNTH_ADSR).sustain, 1);
});

test('the corners: each stage in its quarter, as wide as the cube root of its share, and the release in the last one', () => {
	const corners = envelopeCorners({ attack: 0.25, decay: 2, sustain: 0.5, release: 0.5 }, scale);
	assert.deepEqual(corners[0], [0, 0]);
	assert.ok(near(must(corners[1], 'corners[1]')[0], 0.125) && must(corners[1], 'corners[1]')[1] === 1);
	assert.ok(near(must(corners[2], 'corners[2]')[0], 0.375) && must(corners[2], 'corners[2]')[1] === 0.5);
	assert.ok(near(must(corners[3], 'corners[3]')[0], 0.75));
	assert.ok(near(must(corners[4], 'corners[4]')[0], 0.875) && must(corners[4], 'corners[4]')[1] === 0);
	// Longer than the scale fills the slot and no more.
	assert.ok(near(must(envelopeCorners({ attack: 9, decay: 0, sustain: 1, release: 0 }, scale)[1], 'envelopeCorners[1]')[0], 0.25));
});

test('a corner dragged writes its stages, and goes back to where it was dragged', () => {
	const adsr = { attack: 0.25, decay: 2, sustain: 0.5, release: 1 };
	assert.ok(near(dragCorner(adsr, scale, 1, 0.125, 0.9).attack!, 0.25));
	const decay = dragCorner(adsr, scale, 2, 0.25, 0.3);
	assert.ok(near(decay.decay!, 0.25) && decay.sustain === 0.3);
	assert.deepEqual(dragCorner(adsr, scale, 3, 0.9, 1.4), { sustain: 1 });
	assert.ok(near(dragCorner(adsr, scale, 4, 0.875, 0).release!, 0.5));
	// Dragged left of its stage's start: no time, not a negative one.
	assert.equal(dragCorner(adsr, scale, 2, 0, 0).decay, 0);
	assert.deepEqual(dragCorner(adsr, scale, 0, 0.5, 0.5), {});
	const again = { ...adsr, ...dragCorner(adsr, scale, 4, 0.8, 0) };
	assert.ok(near(must(envelopeCorners(again, scale)[4], 'envelopeCorners[4]')[0], 0.8));
});

test('the nearest draggable corner within reach', () => {
	const points: [number, number][] = [[0, 50], [10, 0], [30, 20], [60, 20], [80, 50]];
	assert.equal(nearestCorner(points, 29, 22, 8), 2);
	assert.equal(nearestCorner(points, 1, 49, 8), -1);
	assert.equal(nearestCorner(points, 45, 45, 8), -1);
});

test('a short envelope is drawn over a second and takes most of the width; a long one at its knobs ranges', () => {
	const short = { attack: 0.05, decay: 0.1, sustain: 0.4, release: 0.2 };
	const fitted = fittedScale(short, scale);
	assert.deepEqual(fitted, { attack: 1, decay: 1, release: 1 });
	assert.ok(must(envelopeCorners(short, fitted)[4], 'envelopeCorners[4]')[0] > 0.7);
	assert.deepEqual(fittedScale({ ...short, release: 9 }, scale), scale);
	// A corner dragged on past its slot goes as far as the knob does.
	assert.equal(dragCorner(short, fitted, 1, 0.5, 1, { ...scale, attack: 9 }).attack, 8);
	assert.equal(dragCorner(short, fitted, 1, 1, 1, scale).attack, 2);
});

test('a longer decay is drawn wider, whatever its time', () => {
	const widths = [0.02, 0.1, 0.15, 0.24, 0.45, 0.8].map((decay) => {
		const adsr = { attack: 0.005, decay, sustain: 0, release: 0.1 };
		const corners = envelopeCorners(adsr, fittedScale(adsr, scale));
		return must(corners[2], 'decay')[0] - must(corners[1], 'attack')[0];
	});
	assert.deepEqual([...widths].sort((a, b) => a - b), widths);
	assert.ok(must(widths[4], '.45') - must(widths[2], '.15') > 0.05);
});
