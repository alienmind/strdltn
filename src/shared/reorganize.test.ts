import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readChains } from './chains.ts';
import { parseArrangement } from './controls.ts';
import { planReorganize, worthReorganizing } from './reorganize.ts';

const SONG = `setcpm(120/4)
const kick = s("bd*4")
const snare = s("~ sd")
const pad = note("<c e>").s("saw")
const drive = stack(kick, snare)
$: arrange(
	[4, pad], // INTRO
	[8, stack(drive, pad)], // DROP
)
`;

function plan(code: string) {
	const result = planReorganize(code);
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	return result;
}

test('one part per instrument, each with its clips', () => {
	const result = plan(SONG);
	assert.deepEqual([...result.tracks].sort(), ['kick', 'pad', 'snare']);
	assert.equal(result.bars, 12);
	assert.equal(result.layered, true);
	const model = readChains(result.code);
	assert.ok(!('error' in model));
	assert.equal(model.chains.length, 3);
	assert.match(result.code, /\$kick: "<~@4 \w+@8>"\.pickRestart\(/);
	assert.match(result.code, /setcpm\(120\/4\)/);
});

test('the new song has the same length and the names of its sections', () => {
	const arrangement = parseArrangement(plan(SONG).code);
	assert.equal(arrangement.lengthCycles, 12);
	assert.deepEqual(arrangement.sections?.map((s) => s.label), ['INTRO', 'DROP']);
});

test('a file with Windows line endings gives the same tracks and sections', () => {
	const result = plan(SONG.replace(/\n/g, '\r\n'));
	assert.deepEqual(result.tracks, plan(SONG).tracks);
	assert.deepEqual(parseArrangement(result.code).sections?.map((s) => s.label), ['INTRO', 'DROP']);
});

test('offered for a layered song only', () => {
	assert.ok(worthReorganizing(SONG));
	assert.equal(worthReorganizing('$: arrange([4, note("c")], [4, note("e")])'), undefined);
	assert.equal(worthReorganizing('$a: s("bd")\n$b: s("sd")'), undefined);
});

test('a song already split is not offered again', () => {
	assert.equal(worthReorganizing(plan(SONG).code), undefined);
});

test('no arrange, and code that does not parse, are refused', () => {
	assert.ok('refused' in planReorganize('$: note("c")'));
	assert.ok('refused' in planReorganize('$: arrange([4, note("c")'));
});

test('a comment of several words gives way to the name of the pattern, a bare stack is numbered', () => {
	const result = plan(SONG.replace('// INTRO', '// the bells come in').replace(' // DROP', ''));
	assert.deepEqual(parseArrangement(result.code).sections?.map((s) => s.label), ['PAD', 'S2']);
});
