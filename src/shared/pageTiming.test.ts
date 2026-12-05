import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_TIMING, timingFrom } from './pageTiming.ts';

test('the page takes its lead from its address, within bounds', () => {
	assert.deepEqual(timingFrom(new URLSearchParams('')), DEFAULT_TIMING);
	assert.deepEqual(timingFrom(new URLSearchParams('lead=0.2')), { lead: 0.2 });
	assert.deepEqual(timingFrom(new URLSearchParams('lead=9')), { lead: 1 });
	assert.deepEqual(timingFrom(new URLSearchParams('lead=-1')), { lead: 0 });
	assert.deepEqual(timingFrom(new URLSearchParams('lead=x')), DEFAULT_TIMING);
});
