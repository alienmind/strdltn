import assert from 'node:assert/strict';
import test from 'node:test';
import { sampleUrls } from './sampleUrls.ts';

test('sampleUrls: a list of addresses is the list', () => {
	assert.deepEqual(sampleUrls(['a.wav', 'b.wav']), ['a.wav', 'b.wav']);
	assert.equal(sampleUrls(['a.wav', 3]), undefined);
});

test('sampleUrls: a pitched sound gives the list of the note closest to A3', () => {
	assert.deepEqual(sampleUrls({ c2: ['low.wav'], a3: ['mid.wav'], c6: ['high.wav'], _base: 'x' }), ['mid.wav']);
	assert.deepEqual(sampleUrls({ c2: ['low.wav'], bb3: ['near.wav'] }), ['near.wav']);
});

test('sampleUrls: anything else has no files', () => {
	assert.equal(sampleUrls(undefined), undefined);
	assert.equal(sampleUrls({ nonote: ['x.wav'] }), undefined);
});
