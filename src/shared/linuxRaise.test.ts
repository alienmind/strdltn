import assert from 'node:assert/strict';
import test from 'node:test';
import { linuxRaise, raiseCommand, raiseLabel, reached } from './linuxRaise.ts';

const limits = (rtprio: number, nice: number) => ({ rtprio: { soft: rtprio, hard: rtprio }, nice: { soft: nice, hard: nice } });
const tools = { chrt: true, rtkit: false };

test('real-time where RLIMIT_RTPRIO allows it and chrt is there, the main thread below the audio thread', () => {
	assert.deepEqual(linuxRaise('audio', limits(98, 31), tools), { how: 'rr', priority: 8 });
	assert.deepEqual(linuxRaise('main', limits(98, 31), tools), { how: 'rr', priority: 7 });
	assert.deepEqual(linuxRaise('audio', limits(7, 0), tools), { how: 'none', why: 'RLIMIT_RTPRIO and RLIMIT_NICE are 0 and rtkit is not there' });
	assert.deepEqual(linuxRaise('main', limits(7, 0), tools), { how: 'rr', priority: 7 });
});

test('nice as low as RLIMIT_NICE allows, at most Chromium\'s values', () => {
	assert.deepEqual(linuxRaise('audio', limits(0, 31), tools), { how: 'nice', nice: -10 });
	assert.deepEqual(linuxRaise('main', limits(0, 31), tools), { how: 'nice', nice: -8 });
	assert.deepEqual(linuxRaise('audio', limits(0, 25), tools), { how: 'nice', nice: -5 });
	assert.deepEqual(linuxRaise('audio', limits(95, 39), { chrt: false, rtkit: false }), { how: 'nice', nice: -10 });
});

test('rtkit when the limits allow nothing, else nothing with the reason', () => {
	assert.deepEqual(linuxRaise('audio', limits(0, 0), { chrt: true, rtkit: true }), { how: 'rtkit', nice: -10 });
	assert.equal(linuxRaise('audio', limits(95, 0), { chrt: false, rtkit: false }).how, 'none');
	assert.match(raiseLabel(linuxRaise('audio', limits(95, 0), { chrt: false, rtkit: false })), /chrt \(util-linux\) is missing/);
	assert.match(raiseLabel(linuxRaise('audio', undefined, tools)), /could not be read/);
});

test('reached: real-time counts above any nice, nice counts when low enough', () => {
	assert.equal(reached({ policy: 'rr', rtPriority: 8, nice: 0 }, { how: 'rr', priority: 8 }), true);
	assert.equal(reached({ policy: 'rr', rtPriority: 5, nice: 0 }, { how: 'rr', priority: 8 }), false);
	assert.equal(reached({ policy: 'other', rtPriority: 0, nice: -10 }, { how: 'rr', priority: 8 }), false);
	assert.equal(reached({ policy: 'other', rtPriority: 0, nice: -11 }, { how: 'nice', nice: -10 }), true);
	assert.equal(reached({ policy: 'other', rtPriority: 0, nice: 5 }, { how: 'rtkit', nice: -10 }), false);
	assert.equal(reached({ policy: 'fifo', rtPriority: 1, nice: 0 }, { how: 'nice', nice: -10 }), true);
	assert.equal(reached(undefined, { how: 'nice', nice: -10 }), false);
});

test('the commands: chrt on the thread id, rtkit with process and thread', () => {
	assert.deepEqual(raiseCommand({ how: 'rr', priority: 8 }, 4000, 4020), ['chrt', ['-r', '-p', '8', '4020']]);
	assert.deepEqual(raiseCommand({ how: 'rtkit', nice: -10 }, 4000, 4020)?.[1].slice(-4), ['tti', '4000', '4020', '-10']);
	assert.equal(raiseCommand({ how: 'nice', nice: -10 }, 4000, 4020), undefined);
	assert.equal(raiseLabel({ how: 'rr', priority: 8 }), 'SCHED_RR 8 (chrt)');
});
