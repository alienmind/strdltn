import assert from 'node:assert/strict';
import test from 'node:test';
import { soundItems } from './catalog.ts';
import { applySwapEdits, currentItem, swapCandidates, swapEdits, swapTexts, swapTokenAt } from './hotSwap.ts';

const items = soundItems([
	{ name: 'rolandtr909_bd', type: 'sample', tag: 'drum-machines', count: 3 },
	{ name: 'rolandtr909_sd', type: 'sample', tag: 'drum-machines', count: 2 },
	{ name: 'rolandtr808_bd', type: 'sample', tag: 'drum-machines', count: 1 },
	{ name: 'linndrum_bd', type: 'sample', tag: 'drum-machines', count: 1 },
	{ name: 'linndrum_hh', type: 'sample', tag: 'drum-machines', count: 1 },
	{ name: 'bd', type: 'sample', count: 24 },
	{ name: 'sd', type: 'sample', count: 2 },
	{ name: 'sawtooth', type: 'synth', count: 1 },
	{ name: 'square', type: 'synth', count: 1 },
]);

test('the token is the sound word under the cursor, with the bank of the chain', () => {
	const code = '$kick: s("bd*4 sd").bank("RolandTR909")';
	const token = swapTokenAt(code, code.indexOf('sd') + 1)!;
	assert.equal(token.kind, 'sound');
	assert.equal(token.word?.text, 'sd');
	assert.equal(token.bank?.text, 'RolandTR909');
	// Elsewhere on the line: the first word of s("...").
	assert.equal(swapTokenAt(code, 0)?.word?.text, 'bd');
	// On the bank: a bank lock, with the word kept to find the same sound in the other banks.
	const bank = swapTokenAt(code, code.indexOf('Roland') + 2)!;
	assert.equal(bank.kind, 'bank');
	assert.equal(bank.word?.text, 'bd');
});

test('the token keeps a variation out of the word and finds a bank on the next line', () => {
	const code = '$hats: s("hh:3*8")\n  .bank("LinnDrum")\n  .gain(.4)\n$x: s("cp")';
	const token = swapTokenAt(code, code.indexOf('hh') + 1)!;
	assert.equal(token.word?.text, 'hh');
	assert.equal(token.bank?.text, 'LinnDrum');
	// From the .gain line the chain is the same.
	assert.equal(swapTokenAt(code, code.indexOf('.gain'))?.word?.text, 'hh');
	assert.equal(swapTokenAt('$: note("c3").lpf(300)', 3), undefined);
});

test('a sound steps through the sounds of the same drum role; with a bank only banked ones', () => {
	const banked = swapTokenAt('$kick: s("bd*4").bank("RolandTR909")', 0)!;
	assert.equal(currentItem(items, banked)?.id, 'sound:rolandtr909_bd');
	assert.deepEqual(
		swapCandidates(items, banked).map((i) => i.id),
		['sound:linndrum_bd', 'sound:rolandtr808_bd', 'sound:rolandtr909_bd'],
	);
	const plain = swapTokenAt('$kick: s("bd*4")', 0)!;
	assert.ok(swapCandidates(items, plain).some((i) => i.id === 'sound:bd'));
	// A synth without a drum role: the other synths.
	assert.deepEqual(
		swapCandidates(items, swapTokenAt('$: note("c3").s("sawtooth")', 20)!).map((i) => i.id),
		['sound:sawtooth', 'sound:square'],
	);
});

test('a bank steps through the banks that have the same sound', () => {
	const token = swapTokenAt('$kick: s("bd*4").bank("RolandTR909")', 26)!;
	assert.deepEqual(
		swapCandidates(items, token).map((i) => i.bank),
		['linndrum', 'rolandtr808', 'rolandtr909'],
	);
});

test('the edits put the new names in and move the token with them', () => {
	const code = '$kick: s("bd*4").bank("RolandTR909")';
	const token = swapTokenAt(code, 0)!;
	const lm = items.find((i) => i.id === 'sound:linndrum_bd')!;
	const first = swapEdits(token, swapTexts(token, lm));
	const once = applySwapEdits(code, first.edits);
	assert.equal(once, '$kick: s("bd*4").bank("linndrum")');
	// Back to the original names from the moved token.
	const back = swapEdits(first.token, { word: 'bd', bank: 'RolandTR909' });
	assert.equal(applySwapEdits(once, back.edits), code);
	// Without a bank, the full name.
	const plain = swapTokenAt('$kick: s("bd sd")', 0)!;
	const step = swapEdits(plain, swapTexts(plain, lm));
	assert.equal(applySwapEdits('$kick: s("bd sd")', step.edits), '$kick: s("linndrum_bd sd")');
	assert.deepEqual(step.token.word, { from: 10, to: 21, text: 'linndrum_bd' });
});

test('a word change before the bank moves the bank span', () => {
	const code = '$x: s("hh").bank("RolandTR909")';
	const token = swapTokenAt(code, 8)!;
	const result = swapEdits(token, { word: 'sd', bank: 'LinnDrum' });
	assert.equal(applySwapEdits(code, result.edits), '$x: s("sd").bank("LinnDrum")');
	const after = applySwapEdits(code, result.edits);
	assert.equal(after.slice(result.token.bank!.from, result.token.bank!.to), 'LinnDrum');
	assert.equal(after.slice(result.token.word!.from, result.token.word!.to), 'sd');
});
