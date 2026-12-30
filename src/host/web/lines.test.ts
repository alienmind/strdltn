import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdits, Lines } from './lines.ts';

test('offsets and places with both line endings', () => {
	for (const text of ['ab\ncd\n\nx', 'ab\r\ncd\r\n\r\nx', '']) {
		const lines = new Lines(text);
		for (let i = 0; i <= text.length; i++) if (text[i] !== '\n' || text[i - 1] !== '\r') assert.equal(lines.offsetAt(lines.placeAt(i)), i, `${JSON.stringify(text)} ${i}`);
	}
	const lines = new Lines('ab\r\ncd');
	assert.equal(lines.line(0), 'ab');
	assert.deepEqual(lines.placeAt(5), { line: 1, character: 1 });
	assert.equal(lines.offsetAt({ line: 0, character: 99 }), 2);
	assert.equal(lines.offsetAt({ line: 9, character: 0 }), 6);
});

test('edits on one text land together, inserts at one place in their order', () => {
	assert.equal(applyEdits('abc', [{ from: 2, to: 3, text: 'C' }, { from: 0, to: 0, text: '1' }, { from: 0, to: 0, text: '2' }]), '12abC');
	assert.equal(applyEdits('abc', [{ from: 0, to: 2, text: '' }, { from: 1, to: 3, text: '' }]), undefined);
});
