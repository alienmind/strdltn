import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CODE_SCALE, mapLocations, readStageCode, scaleStep } from './stageCode.ts';

const view = { show: true, text: 's("bd sd")', anchor: 3, head: 40, theme: 'strudelTheme', fontFamily: 'monospace', fontSize: 16, playing: true };

test('a view from the host is read, its offsets kept inside the text', () => {
	assert.deepEqual(readStageCode(view), { ...view, head: view.text.length });
	assert.deepEqual(readStageCode({ ...view, error: 'oops' })?.error, 'oops');
	assert.equal(readStageCode({ ...view, show: 'yes' }), undefined);
	assert.equal(readStageCode({ ...view, fontSize: Number.NaN }), undefined);
	assert.equal(readStageCode({ ...view, error: 3 }), undefined);
	assert.equal(readStageCode(null), undefined);
});

test('the locations of an evaluation follow text typed after it', () => {
	const evaluated = '$a: s("bd sd")\n$b: s("hh")';
	const locations: [number, number][] = [
		[7, 9],
		[10, 12],
		[21, 23],
	];
	assert.deepEqual(mapLocations(locations, evaluated, evaluated), locations);
	// A line typed above moves every range down by its length.
	const above = `// hi\n${evaluated}`;
	assert.deepEqual(mapLocations(locations, evaluated, above), locations.map(([a, b]) => [a + 6, b + 6]));
	// "sd" replaced by "cp": that range goes, the others stay where their text is.
	const replaced = evaluated.replace('sd', 'cp');
	assert.deepEqual(mapLocations(locations, evaluated, replaced), [
		[7, 9],
		[21, 23],
	]);
});

test('the code size steps and stays in range', () => {
	assert.ok(scaleStep(1, 1) > 1);
	assert.ok(scaleStep(1, -1) < 1);
	assert.equal(scaleStep(CODE_SCALE.max, 1), CODE_SCALE.max);
	assert.equal(scaleStep(CODE_SCALE.min, -1), CODE_SCALE.min);
});
