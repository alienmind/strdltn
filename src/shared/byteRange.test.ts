import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byteRange } from './byteRange.ts';

test('no header, another unit or several ranges send the whole file', () => {
	assert.equal(byteRange(undefined, 100), undefined);
	assert.equal(byteRange('items=0-1', 100), undefined);
	assert.equal(byteRange('bytes=0-1,5-6', 100), undefined);
	assert.equal(byteRange('bytes=-', 100), undefined);
});

test('a start and an end', () => {
	assert.deepEqual(byteRange('bytes=0-9', 100), { start: 0, end: 9 });
	assert.deepEqual(byteRange('bytes=90-200', 100), { start: 90, end: 99 });
	assert.deepEqual(byteRange('bytes=10-', 100), { start: 10, end: 99 });
});

test('a suffix is the last bytes', () => {
	assert.deepEqual(byteRange('bytes=-10', 100), { start: 90, end: 99 });
	assert.deepEqual(byteRange('bytes=-500', 100), { start: 0, end: 99 });
});

test('a range outside the file cannot be satisfied', () => {
	assert.equal(byteRange('bytes=100-', 100), 'unsatisfiable');
	assert.equal(byteRange('bytes=9-3', 100), 'unsatisfiable');
	assert.equal(byteRange('bytes=-0', 100), 'unsatisfiable');
});
