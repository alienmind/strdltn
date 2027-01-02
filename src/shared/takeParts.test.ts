import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytesReplacer } from './bytesJson.ts';
import { readTakePart, TakeJoin, takeParts } from './takeParts.ts';

const WAV = Uint8Array.from({ length: 25 }, (_, i) => i);
const TAKE = { wav: WAV, seconds: 4, bars: 2 };
const overTheWire = (value: unknown): unknown => JSON.parse(JSON.stringify(value, bytesReplacer));

test('a file goes in parts and is whole again, in whatever order they come', () => {
	const parts = takeParts(TAKE, 10).map((part) => readTakePart(overTheWire(part))!);
	assert.equal(parts.length, 3);
	const join = new TakeJoin();
	assert.equal(join.add(parts[2]!), undefined);
	assert.equal(join.add(parts[0]!), undefined);
	assert.deepEqual(join.add(parts[1]!), TAKE);
	assert.equal(join.add(parts[0]!), undefined, 'the next file starts anew');
});

test('anything else is no part', () => {
	for (const bad of [undefined, {}, { index: 0, count: 1, bytes: WAV }, { ...TAKE, index: 1, count: 1, bytes: WAV }, { ...TAKE, index: 0, count: 1e9, bytes: WAV }, { ...TAKE, index: 0, count: 1, bytes: 'x' }]) assert.equal(readTakePart(bad), undefined);
});
