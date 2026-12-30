import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frame, Unframer } from './framing.ts';

test('messages come back whole from parts of any size, an empty one too', () => {
	const messages = [new Uint8Array([1, 2, 3]), new Uint8Array(0), new Uint8Array(300).fill(7)];
	const stream = Uint8Array.from(messages.flatMap((m) => [...frame(m)]));
	for (const size of [1, 3, 5, 1000]) {
		const reader = new Unframer(1000);
		const got: Uint8Array[] = [];
		for (let i = 0; i < stream.length; i += size) got.push(...reader.push(stream.subarray(i, i + size)));
		assert.deepEqual(got, messages);
	}
});

test('a message past the limit throws', () => {
	assert.throws(() => new Unframer(10).push(frame(new Uint8Array(11))), /11 bytes/);
});
