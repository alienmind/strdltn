import assert from 'node:assert/strict';
import test from 'node:test';
import { editMapping, emptyPerformance, macroMoves, mappedValue, morphValues, readPerformance, sameValues, sliderText, toggleMapping, writePerformance } from './macros.ts';

const sliders = [
	{ key: 'VOL', min: 0, max: 1 },
	{ key: 'CUT', min: 200, max: 4000, step: 1 },
];

test('a macro moves each slider over its own range, inverted too', () => {
	let macro = emptyPerformance().macros[0];
	macro = toggleMapping(macro, sliders[0]);
	macro = toggleMapping(macro, sliders[1]);
	macro = editMapping(macro, 'CUT', { min: 3000, max: 500 });
	assert.deepEqual(macroMoves(macro, 0, sliders), [
		{ key: 'VOL', value: '0' },
		{ key: 'CUT', value: '3000' },
	]);
	assert.deepEqual(macroMoves(macro, 0.5, sliders), [
		{ key: 'VOL', value: '0.5' },
		{ key: 'CUT', value: '1750' },
	]);
	// A slider the song no longer has is skipped.
	assert.deepEqual(macroMoves(macro, 1, sliders.slice(0, 1)), [{ key: 'VOL', value: '1' }]);
	assert.equal(mappedValue({ key: 'x', min: 1, max: 0 }, 0.25), 0.75);
});

test('mapping a slider twice takes it off; a mapping can be removed', () => {
	let macro = toggleMapping(emptyPerformance().macros[0], sliders[0]);
	assert.equal(macro.mappings.length, 1);
	macro = toggleMapping(macro, sliders[0]);
	assert.equal(macro.mappings.length, 0);
	macro = editMapping(toggleMapping(macro, sliders[1]), 'CUT', { remove: true });
	assert.equal(macro.mappings.length, 0);
});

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

test('the stored entry is small and reads back', () => {
	assert.equal(writePerformance(emptyPerformance()), undefined);
	const perf = emptyPerformance();
	perf.macros[1] = { name: 'BUILDUP', value: 0.25, mappings: [{ key: 'VOL', min: 0, max: 1 }] };
	perf.snapshots[2] = { values: { VOL: 0.5, CUT: 900 } };
	const written = writePerformance(perf)!;
	assert.equal(written.macros?.length, 2);
	assert.equal(written.snapshots?.length, 3);
	assert.deepEqual(Object.keys(written.snapshots![2]!.values), ['CUT', 'VOL']);
	const read = readPerformance(JSON.parse(JSON.stringify(written)));
	assert.equal(read.macros.length, 8);
	assert.deepEqual(read.macros[1], perf.macros[1]);
	assert.deepEqual(read.snapshots[2], { values: { CUT: 900, VOL: 0.5 } });
	assert.equal(read.snapshots[0], null);
	// Hand-edited nonsense still reads.
	const odd = readPerformance({ macros: [{ value: 7, mappings: [{ key: 'A' }, { key: 'B', min: 0, max: 1 }] }], snapshots: ['x', { values: { A: 'no', B: 2 } }] });
	assert.deepEqual(odd.macros[0], { name: 'Macro 1', value: 1, mappings: [{ key: 'B', min: 0, max: 1 }] });
	assert.deepEqual(odd.snapshots[1], { values: { B: 2 } });
	assert.deepEqual(readPerformance('nonsense'), emptyPerformance());
});
