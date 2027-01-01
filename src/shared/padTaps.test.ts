import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addHits, type PadTap, stepAt, tappedHits } from './padTaps.ts';
import type { Drums } from './steps.ts';

const GRID = { steps: 16, cps: 0.5 };
const playing = (sound: string, ...cycles: number[]): PadTap[] => cycles.map((cycle) => ({ sound, cycle, at: cycle * 2000 }));
const stopped = (sound: string, ...times: number[]): PadTap[] => times.map((at) => ({ sound, at }));
const empty = (...sounds: string[]): Drums => ({ steps: 16, merged: false, rows: sounds.map((sound) => ({ sound, hits: new Array<number>(16).fill(0) })) });
/** The steps with a hit, by sound. */
const stepsOf = (drums: Drums) => Object.fromEntries(drums.rows.map((row) => [row.sound, row.hits.flatMap((hit, step) => (hit ? [step] : []))]));
const written = (taps: PadTap[], drums = empty('bd')) => stepsOf(addHits(drums, tappedHits(taps, GRID)));

test('taps over a playing song fall on the steps they were heard at', () => {
	assert.deepEqual(written(playing('bd', 4.01, 4.24, 4.52, 4.74)), { bd: [0, 4, 8, 12] });
	assert.deepEqual(written(playing('bd', 3.99)), { bd: [0] }, 'a little early is the first step of the next bar');
});

test('only the last bar tapped counts', () => {
	assert.deepEqual(written(playing('bd', 1, 1.125, 1.5, 2.25, 2.75, 3)), { bd: [0, 4, 12] });
	assert.deepEqual(written(playing('bd', 7.5, 7.75, 2, 2.5)), { bd: [0, 8] }, 'what was tapped before the song went back is another take');
});

test('taps with the song stopped start on the first step, at the tempo of the hand', () => {
	assert.deepEqual(written(stopped('bd', 1000, 1500, 2000, 2500)), { bd: [0, 4, 8, 12] });
	assert.deepEqual(written(stopped('bd', 1000, 1440, 1885, 2320)), { bd: [0, 4, 8, 12] }, 'faster than the song');
	assert.deepEqual(written(stopped('bd', 1000, 1565, 2120, 2690)), { bd: [0, 4, 8, 12] }, 'slower than the song');
	assert.deepEqual(written(stopped('bd', 1000, 1375, 1750)), { bd: [0, 3, 6] }, 'a rhythm in time stays as it is');
	assert.deepEqual(written(stopped('bd', 1000, 1100, 9000, 9500)), { bd: [0, 4] }, 'a long pause starts again');
});

test('taps before the song started are not mixed with those over it', () => {
	assert.deepEqual(written([...stopped('bd', 0, 300), ...playing('bd', 1.25)]), { bd: [4] });
	assert.deepEqual(tappedHits([], GRID), []);
});

test('what was tapped is added, with a row for a new sound', () => {
	const drums: Drums = { steps: 16, merged: false, rows: [{ sound: 'bd:3', hits: empty('bd').rows[0]!.hits.with(0, 1), euclid: { k: 1, n: 16, r: 0 } }] };
	const next = addHits(drums, [{ sound: 'bd', cycle: 0.5 }, { sound: 'hh', cycle: 0.25 }]);
	assert.deepEqual(stepsOf(next), { 'bd:3': [0, 8], hh: [4] });
	assert.equal(next.rows[0]?.euclid, undefined);
	assert.equal(addHits(drums, [{ sound: 'bd', cycle: 3 }]), drums, 'a hit that is there changes nothing');
});

test('a row with its own length takes the step it plays at that moment', () => {
	const row = { sound: 'bd', hits: [0, 0, 0, 0, 0], rate: 16 };
	assert.equal(stepAt(row, 16, 6 / 16), 1);
	assert.equal(stepAt({ ...row, hits: new Array<number>(16).fill(0), dir: 'backward' }, 16, 0), 15);
	assert.equal(addHits({ steps: 16, merged: false, rows: [row] }, [{ sound: 'bd', cycle: 12 / 16 }]).rows[0]?.hits.length, 5);
});
