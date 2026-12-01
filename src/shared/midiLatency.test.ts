import assert from 'node:assert/strict';
import test from 'node:test';
import { LatencyStats, latencyLine } from './midiLatency.ts';

test('the summary keeps the last notes and says median, p95 and max', () => {
	const stats = new LatencyStats();
	assert.equal(stats.summary(), undefined);
	for (let i = 1; i <= 100; i++) stats.add(i);
	stats.add(Number.NaN);
	assert.equal(stats.count, 100);
	assert.deepEqual(stats.summary(), { count: 64, median: 69, p95: 97, max: 100 });
});

test('the line says what was measured, or that nothing was', () => {
	assert.match(latencyLine(undefined, undefined), /no note/);
	const s = { count: 3, median: 12.4, p95: 20, max: 31.6 };
	assert.equal(latencyLine(s, undefined), 'MIDI in latency over the last 3 notes: to the sound scheduled median 12 ms, p95 20 ms, max 32 ms');
	assert.match(latencyLine(s, s), /; to the speakers median 12 ms/);
});
