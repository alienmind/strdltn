import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyHistory, HISTORY_SIZE, isViewMode, nextSongView, otherSongView, type Place, step, visit } from './viewHistory.ts';

const at = (mode: Place['mode'], line?: number): Place => ({ uri: 'file:///a.strudel', mode, ...(line !== undefined ? { line } : {}) });

test('back and forward walk the places as a browser does, and a new place drops what was ahead', () => {
	let h = emptyHistory();
	h = visit(h, at('strudel', 3));
	h = visit(h, at('arrangement'));
	h = visit(h, at('session'));
	let r = step(h, -1);
	assert.deepEqual(r.place, at('arrangement'));
	r = step(r.history, -1);
	assert.deepEqual(r.place, at('strudel', 3));
	assert.equal(step(r.history, -1).place, undefined);
	r = step(r.history, 1);
	assert.deepEqual(r.place, at('arrangement'));
	const branched = visit(r.history, at('text', 7));
	assert.deepEqual(branched.places.map((p) => p.mode), ['strudel', 'arrangement', 'text']);
	assert.equal(step(branched, 1).place, undefined);
});

test('the same place is not added twice, and the oldest go past the size', () => {
	let h = visit(visit(emptyHistory(), at('session')), at('session'));
	assert.equal(h.places.length, 1);
	for (let i = 0; i < HISTORY_SIZE + 5; i++) h = visit(h, at('strudel', i));
	assert.equal(h.places.length, HISTORY_SIZE);
	assert.equal(h.at, HISTORY_SIZE - 1);
});

test('Tab swaps Arrangement and Session', () => {
	assert.equal(otherSongView('arrangement'), 'session');
	assert.equal(otherSongView('session'), 'arrangement');
	assert.equal(otherSongView('strudel'), 'arrangement');
	assert.deepEqual((['strudel', 'arrangement', 'session'] as const).map(nextSongView), ['arrangement', 'session', 'strudel']);
	assert.ok(isViewMode('text') && !isViewMode('clip'));
});
