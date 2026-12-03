import assert from 'node:assert/strict';
import test from 'node:test';
import { AheadQuery, frameDue, frameRateOf, frameStep, keptAtStart, MAX_GAP } from './drawFrame.ts';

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

test('drawFrame: at 60 every frame draws, at 30 every other frame of a 60 Hz display, early frames included', () => {
	assert.equal(frameDue(16, 0, 60), true);
	const drawn: number[] = [];
	let last: number | undefined;
	for (let i = 0; i < 12; i++) {
		const time = i * 16.67 - (i % 3 === 0 ? 1 : 0);
		if (frameDue(time, last, 30)) {
			drawn.push(i);
			last = time;
		}
	}
	assert.deepEqual(drawn, [0, 2, 4, 6, 8, 10]);
});

test('drawFrame: a frame rate that is not offered draws every frame', () => {
	assert.equal(frameRateOf(30), 30);
	assert.equal(frameRateOf('30'), 60);
	assert.equal(frameRateOf(24), 60);
});

/** A pattern of one onset every eighth of a cycle, counting its queries. */
function eighths() {
	const asked: [number, number][] = [];
	const query = (begin: number, end: number) => {
		asked.push([begin, end]);
		const haps = [];
		for (let k = Math.ceil(begin * 8 - 1e-9) || 0; k / 8 < end - 1e-9; k++) haps.push({ ...hap(k / 8, k / 8 + 0.125), whole: { begin: k / 8 } });
		return haps;
	};
	return { asked, query };
}

test('drawFrame: the ahead query hands out the same onsets as a query per frame, with a query a quarter cycle', () => {
	const { asked, query } = eighths();
	const ahead = new AheadQuery<ReturnType<typeof query>[number]>(0.25);
	const got: number[] = [];
	for (let frame = 0; frame < 60; frame++) {
		const begin = frame / 60;
		got.push(...ahead.take('p', query, begin, begin + 1 / 60).map((h) => h.begin));
	}
	assert.deepEqual(got, [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]);
	assert.ok(asked.length <= 5, `queries: ${asked.length}`);
});

test('drawFrame: a new pattern or a seek back starts the ahead query over', () => {
	const { asked, query } = eighths();
	const ahead = new AheadQuery<ReturnType<typeof query>[number]>(0.25);
	ahead.take('p', query, 0, 0.1);
	ahead.take('q', query, 0.1, 0.2);
	ahead.take('q', query, 0, 0.05);
	assert.equal(asked.length, 3);
	assert.deepEqual(ahead.take('q', query, 0.05, 0.13).map((h) => h.begin), [0.125]);
});

test('drawFrame: after a seek back the ahead query hands out the onsets again from the next frame', () => {
	const { query } = eighths();
	const ahead = new AheadQuery<ReturnType<typeof query>[number]>(0.25);
	let last = 0;
	const frame = (to: number) => {
		const got = ahead.take('p', query, Math.max(last, to - MAX_GAP), to).map((h) => h.begin);
		last = to;
		return got;
	};
	for (let time = 0.05; time <= 20; time += 0.05) frame(time);
	assert.deepEqual(frame(4), []);
	const got: number[] = [];
	for (let time = 4.05; time <= 5 + 1e-9; time += 0.05) got.push(...frame(time));
	assert.deepEqual(got, [4, 4.125, 4.25, 4.375, 4.5, 4.625, 4.75, 4.875]);
});
