import assert from 'node:assert/strict';
import test from 'node:test';
import type { Point } from './automation.ts';
import { bendSegment, drawInto, moveSegment, segmentAt } from './automationShape.ts';

const lane: Point[] = [[0, 0.2], [4, 0.8], [8, 0.8], [12, 0.2]];

test('the segment under a cycle starts at the point before it', () => {
	assert.equal(segmentAt(lane, 2), 0);
	assert.equal(segmentAt(lane, 8), 2);
	assert.equal(segmentAt(lane, 12), undefined);
});

test('a segment dragged moves both of its ends, inside the range', () => {
	assert.deepEqual(moveSegment(lane, 1, 0.3, 0, 1), [[0, 0.2], [4, 1], [8, 1], [12, 0.2]]);
	assert.deepEqual(moveSegment(lane, 1, -0.1, 0, 1), [[0, 0.2], [4, 0.7], [8, 0.7], [12, 0.2]]);
});

test('a drag up bulges a rising segment up (bend under 1) and a falling one up (bend over 1); a hold does not bend', () => {
	assert.deepEqual(bendSegment(lane, 0, -40)[0], [0, 0.2, 0.5]);
	assert.deepEqual(bendSegment(lane, 2, -40)[2], [8, 0.8, 2]);
	assert.deepEqual(bendSegment(lane, 1, -40)[1], [4, 0.8]);
	// Back to where it started: straight again.
	assert.deepEqual(bendSegment(bendSegment(lane, 0, -40), 0, 40)[0], [0, 0.2]);
});

test('a stretch drawn by hand takes the place of the points under it', () => {
	const drawn: Point[] = [[2, 0.5], [3, 0.5], [5, 0.5], [6, 0.9]];
	assert.deepEqual(drawInto(lane, drawn, 0.01), [[0, 0.2], [2, 0.5], [5, 0.5], [6, 0.9], [8, 0.8], [12, 0.2]]);
});
