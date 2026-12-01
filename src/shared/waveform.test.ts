import assert from 'node:assert/strict';
import test from 'node:test';
import { MARK_GAP, moveMark, samplePeaks, trimSuffix, viewFraction, viewPosition, zoomAt } from './waveform.ts';

test('the peaks are the loudest sample of each bar, over the part in view', () => {
	const data = [0, 0.5, -1, 0.25, 0, -0.75, 0.125, 0];
	assert.deepEqual([...samplePeaks(data, 4, 0, 1)], [0.5, 1, 0.75, 0.125]);
	// The second half only, in two bars.
	assert.deepEqual([...samplePeaks(data, 2, 0.5, 1)], [0.75, 0.125]);
	assert.equal(samplePeaks([], 4, 0, 1).length, 4);
	assert.equal(samplePeaks(data, 0, 0, 1).length, 0);
});

test('a trim writes begin and end rounded to hundredths, nothing for the whole sample', () => {
	assert.equal(trimSuffix({ begin: 0, end: 1 }), '');
	assert.equal(trimSuffix({ begin: 0.254, end: 1 }), '.begin(0.25)');
	assert.equal(trimSuffix({ begin: 0, end: 0.5 }), '.end(0.5)');
	assert.equal(trimSuffix({ begin: 0.1, end: 0.9 }), '.begin(0.1).end(0.9)');
});

test('a mark stays on its side of its partner, a gap apart', () => {
	const marks = { begin: 0.2, end: 0.6 };
	assert.deepEqual(moveMark(marks, 'begin', 0.9), { begin: 0.6 - MARK_GAP, end: 0.6 });
	assert.deepEqual(moveMark(marks, 'begin', -1), { begin: 0, end: 0.6 });
	assert.deepEqual(moveMark(marks, 'end', 0.1), { begin: 0.2, end: 0.2 + MARK_GAP });
	assert.deepEqual(moveMark(marks, 'end', 3), { begin: 0.2, end: 1 });
	// The loop's marks, with its end at 1 when the code does not write one.
	assert.equal(moveMark(marks, 'loopBegin', 1).loopBegin, 1 - MARK_GAP);
	assert.equal(moveMark({ ...marks, loopBegin: 0.5 }, 'loopEnd', 0.4).loopEnd, 0.5 + MARK_GAP);
	// The loop may stand outside begin and end: superdough plays it as written.
	assert.equal(moveMark(marks, 'loopBegin', 0.05).loopBegin, 0.05);
});

test('a wheel notch zooms around the pointer and keeps the view inside the sample', () => {
	const view = zoomAt({ zoom: 1, start: 0 }, 0.5, true);
	assert.equal(view.zoom, 1.35);
	// The pointer's place in the sample stays under the pointer.
	assert.ok(Math.abs(viewPosition(view, 0.5) - 0.5) < 1e-9);
	assert.deepEqual(zoomAt({ zoom: 1, start: 0 }, 0.5, false), { zoom: 1, start: 0 });
	let deep = { zoom: 1, start: 0 };
	for (let i = 0; i < 20; i++) deep = zoomAt(deep, 1, true);
	assert.equal(deep.zoom, 8);
	assert.equal(deep.start, 1 - 1 / 8);
});

test('a place across the view and a fraction of the sample turn into each other', () => {
	const view = { zoom: 2, start: 0.25 };
	assert.equal(viewPosition(view, 0.5), 0.5);
	assert.equal(viewFraction(view, 0.5), 0.5);
	assert.equal(viewFraction(view, 2), 0.75);
	assert.ok(viewPosition(view, 0.1) < 0);
});
