import assert from 'node:assert/strict';
import test from 'node:test';
import { freshStageBudget, nextStageBudget, STAGE_RECOVER_MS } from './stageBudget.ts';

test('stageBudget: a fresh stage draws on every frame', () => {
	assert.equal(freshStageBudget(0).fps, 60);
});

test('stageBudget: each look with underruns takes the next lower rate, down to 15', () => {
	let budget = freshStageBudget(0);
	budget = nextStageBudget(budget, 3, 1000);
	assert.deepEqual(budget, { fps: 30, ceiling: 60, since: 1000, lowered: 1 });
	budget = nextStageBudget(budget, 1, 2000);
	assert.deepEqual(budget, { fps: 15, ceiling: 60, since: 2000, lowered: 2 });
	budget = nextStageBudget(budget, 1, 3000);
	assert.deepEqual(budget, { fps: 15, ceiling: 60, since: 3000, lowered: 2 });
});

test('stageBudget: a calm spell steps the rate back up one at a time', () => {
	let budget = { fps: 15, ceiling: 60, since: 0, lowered: 2 };
	budget = nextStageBudget(budget, 0, STAGE_RECOVER_MS - 1);
	assert.equal(budget.fps, 15);
	budget = nextStageBudget(budget, 0, STAGE_RECOVER_MS);
	assert.deepEqual(budget, { fps: 30, ceiling: 60, since: STAGE_RECOVER_MS, lowered: 2 });
	budget = nextStageBudget(budget, 0, STAGE_RECOVER_MS + 1000);
	assert.equal(budget.fps, 30);
	budget = nextStageBudget(budget, 0, 2 * STAGE_RECOVER_MS);
	assert.equal(budget.fps, 60);
});

test('stageBudget: an underrun during the calm spell starts it again', () => {
	let budget = { fps: 30, ceiling: 60, since: 0, lowered: 1 };
	budget = nextStageBudget(budget, 0, STAGE_RECOVER_MS - 100);
	budget = nextStageBudget(budget, 1, STAGE_RECOVER_MS - 50);
	assert.equal(budget.fps, 15);
	assert.equal(nextStageBudget(budget, 0, STAGE_RECOVER_MS + 100).fps, 15);
});

test('stageBudget: at full rate a calm look changes nothing', () => {
	const budget = freshStageBudget(0);
	assert.equal(nextStageBudget(budget, 0, 10 * STAGE_RECOVER_MS), budget);
});

test('stageBudget: a ceiling is where it starts and the highest it climbs back to', () => {
	let budget = freshStageBudget(0, 30);
	assert.equal(budget.fps, 30);
	budget = nextStageBudget(budget, 2, 1000);
	assert.equal(budget.fps, 15);
	budget = nextStageBudget(budget, 0, 1000 + STAGE_RECOVER_MS);
	assert.equal(budget.fps, 30);
	assert.equal(nextStageBudget(budget, 0, 1000 + 3 * STAGE_RECOVER_MS).fps, 30);
});

test('stageBudget: a ceiling that is not a known rate draws on every frame', () => {
	assert.equal(freshStageBudget(0, 'fast').fps, 60);
	assert.equal(freshStageBudget(0, 24).fps, 60);
});
