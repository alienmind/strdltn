import assert from 'node:assert/strict';
import test from 'node:test';
import { frameStep, keptAtStart, MAX_GAP } from './drawFrame.ts';

/** A hap at `begin` with an onset; past and future as upstream's Hap answers them. */
const hap = (begin: number, end = begin + 0.25) => ({
	begin,
	hasOnset: () => true,
	isInNearPast: (margin: number, time: number) => end >= time - margin && begin <= time,
	isInFuture: (time: number) => begin > time,
});
type H = ReturnType<typeof hap>;

test('drawFrame: a frame queries from the end of the last one to now plus the lookahead', () => {
	const asked: [number, number][] = [];
	const step = frameStep<H>([], 2, 1.95, { lookahead: 0, lookbehind: 0 }, (b, e) => (asked.push([b, e]), [hap(1.97)]));
	assert.deepEqual(asked, [[1.95, 2]]);
	assert.equal(step.last, 2);
	assert.equal(step.haps.length, 1);
});

test('drawFrame: after a long gap it queries at most MAX_GAP back', () => {
	const asked: [number, number][] = [];
	frameStep<H>([], 5, 1, { lookahead: 0.5, lookbehind: 0 }, (b, e) => (asked.push([b, e]), []));
	assert.deepEqual(asked, [[5.5 - MAX_GAP, 5.5]]);
});

test('drawFrame: kept haps stay while within the lookbehind and leave after it', () => {
	const kept = [hap(1), hap(3)];
	const step = frameStep<H>(kept, 3.1, 3.1, { lookahead: 0, lookbehind: 1 }, () => []);
	assert.deepEqual(step.haps.map((h) => h.begin), [3]);
});

test('drawFrame: a new evaluation keeps the haps up to now and drops the future ones', () => {
	assert.deepEqual(keptAtStart([hap(1), hap(2.5)], 2).map((h) => h.begin), [1]);
});
