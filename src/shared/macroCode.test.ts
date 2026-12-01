import assert from 'node:assert/strict';
import test from 'node:test';
import { type Edits, type MixerModel, readChains } from './chains.ts';
import { macroMapEdits, macroMappingEdits, macroName, macroRenameEdits, macroSliderValue, parseSnapshotValues, readPerformanceCode, snapshotEdits, snapshotLine } from './macroCode.ts';
import { must } from './must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of result.edits) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

function model(code: string): MixerModel {
	const result = readChains(code);
	if ('error' in result) throw new Error(result.error);
	return result;
}

const song = 'setcps(0.5)\nconst VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(VOL)\n$bass: note("c2").lpf(slider(800, 200, 4000))\n';

test('mapping a slider makes the macro on its slot and writes the range where the slider was', () => {
	const out = apply(song, macroMapEdits(song, 0, 1));
	assert.equal(out, '// @macro 1 MACRO_1\nconst MACRO_1 = slider(0, 0, 1)\nsetcps(0.5)\nconst VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(VOL)\n$bass: note("c2").lpf(MACRO_1.range(200, 4000)/*macro slider(800, 200, 4000)*/)\n');
	const performance = readPerformanceCode(out, model(out));
	assert.equal(must(performance.macros[0], 'macros[0]').name, 'MACRO_1');
	assert.deepEqual(must(performance.macros[0], 'macros[0]').mappings, [{ key: 'bass.lpf', min: 200, max: 4000 }]);
	assert.equal(must(performance.macros[1], 'macros[1]').name, 'Macro 2');
	// A constant is mapped where the parts use it; a second macro goes below the first.
	const two = apply(out, macroMapEdits(out, 2, model(out).sliders.findIndex((s) => s.constant === 'VOL')));
	assert.match(two, /const MACRO_1 = slider\(0, 0, 1\)\n\/\/ @macro 3 MACRO_3\nconst MACRO_3 = slider\(0, 0, 1\)\n/);
	assert.match(two, /\.gain\(MACRO_3\.range\(0, 1\)\/\*macro VOL\*\/\)/);
	assert.deepEqual(must(readPerformanceCode(two, model(two)).macros[2], 'macros[2]').mappings, [{ key: 'VOL', min: 0, max: 1 }]);
});

test('a mapping takes a new range, and removed puts the slider back', () => {
	const mapped = apply(song, macroMapEdits(song, 0, 1));
	const ranged = apply(mapped, macroMappingEdits(mapped, 0, 'bass.lpf', { max: 1200 }));
	assert.match(ranged, /MACRO_1\.range\(200, 1200\)\/\*macro slider\(800, 200, 4000\)\*\//);
	const back = apply(ranged, macroMappingEdits(ranged, 0, 'bass.lpf', { remove: true }));
	assert.match(back, /\.lpf\(slider\(800, 200, 4000\)\)/);
	// The macro stays, empty.
	assert.equal(must(readPerformanceCode(back, model(back)).macros[0], 'macros[0]').mappings.length, 0);
});

test('the knob is the macro slider: its value reads as 0 to 1, and turning writes into it', () => {
	const mapped = apply(song, macroMapEdits(song, 0, 1)).replace('MACRO_1 = slider(0, 0, 1)', 'MACRO_1 = slider(0.25, 0, 1)');
	const m = model(mapped);
	assert.equal(must(readPerformanceCode(mapped, m).macros[0], 'macros[0]').value, 0.25);
	assert.deepEqual(macroSliderValue(m, 'MACRO_1', 0.75), { index: 0, value: 0.75 });
	assert.equal(macroSliderValue(m, 'NOPE', 1), undefined);
});

test('rename changes the header, the constant and every use, and makes a macro on an empty slot', () => {
	const mapped = apply(song, macroMapEdits(song, 0, 1));
	const renamed = apply(mapped, macroRenameEdits(mapped, 0, 'build up'));
	assert.match(renamed, /\/\/ @macro 1 BUILD_UP\nconst BUILD_UP = slider/);
	assert.match(renamed, /BUILD_UP\.range\(200, 4000\)/);
	assert.ok(!renamed.includes('MACRO_1'));
	// A name in use gets a number.
	assert.match(apply(song, macroRenameEdits(song, 4, 'vol')), /\/\/ @macro 5 VOL_2\nconst VOL_2 = slider\(0, 0, 1\)\n/);
	assert.equal(macroName(' 808 kick! '), 'M_808_KICK');
});

test('snapshots are comment lines in slot order above the code, stored, replaced and cleared', () => {
	const one = apply(song, snapshotEdits(song, 1, { VOL: 0.5, 'bass.lpf': 1200, 'slider 3': 0.25 }));
	assert.ok(one.startsWith('// @snapshot 2 bass.lpf=1200 "slider 3"=0.25 VOL=0.5\nsetcps(0.5)'), one);
	const two = apply(one, snapshotEdits(one, 0, { VOL: 1 }));
	assert.ok(two.startsWith('// @snapshot 1 VOL=1\n// @snapshot 2 '), two);
	const performance = readPerformanceCode(two, model(two));
	assert.deepEqual(performance.snapshots[0], { values: { VOL: 1 } });
	assert.deepEqual(performance.snapshots[1], { values: { 'slider 3': 0.25, VOL: 0.5, 'bass.lpf': 1200 } });
	const replaced = apply(two, snapshotEdits(two, 0, { VOL: 0 }));
	assert.ok(replaced.startsWith('// @snapshot 1 VOL=0\n// @snapshot 2'));
	assert.equal(apply(apply(replaced, snapshotEdits(replaced, 0, null)), snapshotEdits(apply(replaced, snapshotEdits(replaced, 0, null)), 1, null)), song);
	// Above the macros when the song has some.
	const mapped = apply(song, macroMapEdits(song, 0, 1));
	assert.match(apply(mapped, snapshotEdits(mapped, 0, { VOL: 1 })), /\/\/ @snapshot 1 VOL=1\n\/\/ @macro 1 MACRO_1\n/);
});

test('snapshot values read leniently', () => {
	assert.deepEqual(parseSnapshotValues(' A=1 "b c"=2 bad=x =3 d=-0.5'), { A: 1, 'b c': 2, d: -0.5 });
	assert.equal(snapshotLine(0, {}), '// @snapshot 1');
});
