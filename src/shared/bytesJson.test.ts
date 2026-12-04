import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesReplacer, readByteRecord, readBytes } from './bytesJson.ts';

test('bytes go through JSON as base64 and come back the same', () => {
	const bytes = new Uint8Array(100_000).map((_, i) => (i * 7) % 256);
	const text = JSON.stringify({ data: bytes, other: 1 }, bytesReplacer);
	assert.ok(text.length < bytes.length * 1.4);
	const back = JSON.parse(text) as { data: unknown; other: number };
	assert.deepEqual(readBytes(back.data), bytes);
	assert.equal(back.other, 1);
});

test('what is not bytes reads as undefined, and is left out of a record', () => {
	assert.equal(readBytes({ $bytes: '%%%' }), undefined);
	assert.equal(readBytes([1, 2]), undefined);
	assert.equal(readBytes(null), undefined);
	const files = readByteRecord(JSON.parse(JSON.stringify({ a: new Uint8Array([1, 2]), b: 'x' }, bytesReplacer)));
	assert.deepEqual(Object.keys(files), ['a']);
	assert.deepEqual(files.a, new Uint8Array([1, 2]));
});
