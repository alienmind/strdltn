import assert from 'node:assert/strict';
import test from 'node:test';
import { barWindow, cycleAt, emptyTally, isSkipMessage, overdueMs, probeStep, type ProbeSources, recordDropped, recordLoad, recordLongTask, recordSkip, recordStart, recordUnderruns, START_WAIT_MS, summarizeAudio } from './audioProbe.ts';

test('audio probe: a measurement asked before Play waits for the start and for the first tick after it', () => {
	const look = { started: false, ticks: 0, seenStarted: false, windowSet: false, waitedMs: 500 };
	assert.equal(probeStep(look), 'wait');
	assert.equal(probeStep({ ...look, waitedMs: START_WAIT_MS + 1 }), 'stopped');
	// Started, no tick yet: the clock still holds the previous play's start.
	assert.equal(probeStep({ ...look, started: true }), 'wait');
	assert.equal(probeStep({ ...look, started: true, ticks: 1 }), 'measure');
	// A tempo change resets the ticks: a window already set goes on.
	assert.equal(probeStep({ ...look, started: true, ticks: 0, seenStarted: true, windowSet: true }), 'measure');
	// The song stopped during the measurement.
	assert.equal(probeStep({ ...look, seenStarted: true, windowSet: true }), 'stopped');
	// No scheduler in reach (upstream's page without Cyclist's fields): the clock gives the bars.
	assert.equal(probeStep({ ...look, started: undefined, ticks: undefined }), 'measure');
});

test('audio probe: a window that does not end in one and a half times its length is given up', () => {
	assert.equal(overdueMs(8, 0.5), 27_000);
	assert.equal(overdueMs(1, 2), 20_000);
	// A stopped tempo does not wait forever.
	assert.equal(overdueMs(8, 0), 270_000);
});

const ALL: ProbeSources = { renderCapacity: true, playbackStats: true, longTasks: true, scheduler: true };
const NONE: ProbeSources = { renderCapacity: false, playbackStats: false, longTasks: false, scheduler: false };

test('audio probe: a note started in the past is late, one with little lead is at risk, an untimed start is no note', () => {
	const tally = emptyTally(ALL);
	recordStart(tally, 4, 10.15, 10.0);
	recordStart(tally, 4, 10.01, 10.0);
	recordStart(tally, 4, 9.97, 10.0);
	recordStart(tally, 4, undefined, 10.0);
	recordStart(tally, 4, 0, 10.0);
	// superdough parks a released node 5 s ahead: not a note.
	recordStart(tally, 4, 15, 10.0);
	const { summary, rows } = summarizeAudio(tally, 4, 4);
	assert.equal(summary.starts, 3);
	assert.equal(summary.late, 1);
	assert.equal(summary.worstLateMs, 30);
	assert.equal(summary.lowLead, 1);
	assert.equal(summary.immediate, 2);
	assert.equal(summary.leadMs.min, -30);
	assert.deepEqual(summary.glitched, [5]);
	assert.equal(rows[0]?.bar, 5);
	assert.equal(rows[0]?.minLeadMs, -30);
});

test('audio probe: a clean bar is not a glitch, a skip, a dropped slot or an underrun is', () => {
	const tally = emptyTally(ALL);
	for (let bar = 0; bar < 5; bar++) recordStart(tally, bar, bar + 0.2, bar);
	recordSkip(tally, 1);
	recordDropped(tally, 2, 2);
	recordUnderruns(tally, 3, 1, 0.003);
	recordLoad(tally, 4, 0.7, 0);
	const { summary } = summarizeAudio(tally, 0, 4);
	assert.equal(summary.bars, 5);
	assert.deepEqual(summary.glitched, [2, 3, 4]);
	assert.equal(summary.skipped, 1);
	assert.equal(summary.slotsDropped, 2);
	assert.equal(summary.underrunEvents, 1);
	assert.equal(summary.underrunMs, 3);
	assert.equal(summary.peakLoad, 0.7);
	assert.equal(summary.leadMs.p50, 200);
});

test('audio probe: a render quantum that missed its deadline is a glitch, the load alone is not', () => {
	const tally = emptyTally(ALL);
	recordLoad(tally, 0, 0.95, 0);
	recordLoad(tally, 1, 0.99, 0.01);
	recordLoad(tally, 1, 0.5, 0);
	const { summary, rows } = summarizeAudio(tally, 0, 1);
	assert.deepEqual(summary.glitched, [2]);
	assert.equal(rows[1]?.peakLoad, 0.99);
	assert.equal(summary.underrunRatio, 0.01);
});

test('audio probe: a source the page lacks reports null, not 0', () => {
	const tally = emptyTally(NONE);
	recordStart(tally, 0, 0.2, 0);
	recordLongTask(tally, 0, 80);
	recordUnderruns(tally, 0, 3, 0.01);
	const { summary, rows } = summarizeAudio(tally, 0, 0);
	assert.equal(summary.peakLoad, null);
	assert.equal(summary.underrunEvents, null);
	assert.equal(summary.longTaskMaxMs, null);
	assert.equal(summary.slotsDropped, null);
	assert.equal(rows[0]?.glitch, false);
	assert.equal(summary.leadMs.p5, 200);
});

test('audio probe: long tasks keep the worst of the bar, bars outside the window are left out', () => {
	const tally = emptyTally(ALL);
	recordLongTask(tally, 2, 60);
	recordLongTask(tally, 2, 140);
	recordLongTask(tally, 9, 900);
	const { summary } = summarizeAudio(tally, 1, 3);
	assert.equal(summary.longTasks, 2);
	assert.equal(summary.longTaskMaxMs, 140);
	// Long tasks alone are a cause, not something heard.
	assert.equal(summary.glitchBars, 0);
});

test('audio probe: the window starts after a warm-up bar', () => {
	assert.deepEqual(barWindow(24.3, 8), { warmUp: 25, first: 26, last: 33 });
	assert.deepEqual(barWindow(0, 4), { warmUp: 0, first: 1, last: 4 });
});

test('audio probe: the cycle at a time follows Cyclist and its tempo changes', () => {
	const clock = { cps: 0.5, latency: 0.1, num_cycles_at_cps_change: 2, seconds_at_cps_change: 10 };
	assert.equal(cycleAt(clock, 10.1), 2);
	assert.equal(cycleAt(clock, 12.1), 3);
});

test('audio probe: the lines of superdough that drop a note are recognized', () => {
	assert.ok(isSkipMessage('[webaudio] skip hap: still loading 0.02'));
	assert.ok(isSkipMessage('[sampler] loading sound "bd:0" took too long'));
	assert.ok(isSkipMessage('[superdough]: cannot schedule sounds in the past (target: 1.00, now: 1.02)'));
	assert.ok(!isSkipMessage('[cyclist] start'));
});
