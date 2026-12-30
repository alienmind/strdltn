import assert from 'node:assert/strict';
import test from 'node:test';
import { type ClipSegment, clipPieces, launchSpan, launchSegment, modeAt } from './clipLaunch.ts';

test('a part without segments plays as the song', () => {
	assert.deepEqual(clipPieces([], 3, 3.25), [{ begin: 3, end: 3.25, offset: 0 }]);
});

test('a stop from a bar line silences the part from there', () => {
	const segments: ClipSegment[] = [{ from: 4, mode: { kind: 'stop' } }];
	assert.deepEqual(clipPieces(segments, 3.9, 4.1), [
		{ begin: 3.9, end: 4, offset: 0 },
		{ begin: 4, end: 4.1 },
	]);
});

test('a loop of section 8..10 from bar 5 plays bar 8 at 5, bar 9 at 6, bar 8 again at 7', () => {
	const segments: ClipSegment[] = [{ from: 5, mode: { kind: 'loop', start: 8, length: 2 } }];
	assert.deepEqual(clipPieces(segments, 5, 5.5), [{ begin: 5, end: 5.5, offset: 3 }]);
	assert.deepEqual(clipPieces(segments, 6.5, 7.5), [
		{ begin: 6.5, end: 7, offset: 3 },
		{ begin: 7, end: 7.5, offset: 1 },
	]);
});

test('a new launch replaces what was to come and keeps what plays now', () => {
	let segments = launchSegment([], 4, { kind: 'loop', start: 0, length: 4 }, 3.5);
	segments = launchSegment(segments, 6, { kind: 'stop' }, 5.2);
	assert.deepEqual(segments.map((s) => [s.from, s.mode.kind]), [
		[4, 'loop'],
		[6, 'stop'],
	]);
	segments = launchSegment(segments, 6, { kind: 'song' }, 5.4);
	assert.deepEqual(segments.map((s) => [s.from, s.mode.kind]), [
		[4, 'loop'],
		[6, 'song'],
	]);
	assert.equal(modeAt(segments, 5).kind, 'loop');
	assert.equal(modeAt(segments, 3).kind, 'song');
});

test('an alt segment plays its own pattern from its own start', () => {
	const segments: ClipSegment[] = [{ from: 6, mode: { kind: 'alt', id: 3 } }];
	assert.deepEqual(clipPieces(segments, 5.5, 6.5), [
		{ begin: 5.5, end: 6, offset: 0 },
		{ begin: 6, end: 6.5, offset: -6, alt: 3 },
	]);
});

test('a clip is launched as it plays in the scene of its cell', () => {
	const runs = [{ key: 'A', start: 0, bars: 4 }, { start: 4, bars: 4 }, { key: 'A', start: 8, bars: 16 }];
	assert.deepEqual(launchSpan(runs, 'A', { start: 16, cycles: 4 }), { start: 16, length: 4 });
	assert.deepEqual(launchSpan(runs, 'A', { start: 4, cycles: 4 }), { start: 0, length: 4 }, 'it does not play in that scene');
	assert.deepEqual(launchSpan(runs, 'A'), { start: 0, length: 4 });
	assert.equal(launchSpan(runs, 'B'), undefined);
});
