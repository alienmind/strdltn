import assert from 'node:assert/strict';
import test from 'node:test';
import { descendantTimes, parseProcStat, parsePsRows, parseWindowsRows, psTimeMs, spinner } from './processTimes.ts';

test('processTimes: Windows lines in 100 ns units, empty and broken lines skipped', () => {
	assert.deepEqual(parseWindowsRows('10 1 50000000 1\r\n\r\nx y z\r\n11 1 20000 0\r\n'), [
		{ pid: 10, ppid: 1, ms: 5000, renderer: true },
		{ pid: 11, ppid: 1, ms: 2, renderer: false },
	]);
});

test('processTimes: ps times with hundredths, minutes, hours and days', () => {
	assert.equal(psTimeMs('0:01.25'), 1250);
	assert.equal(psTimeMs('01:02:03'), 3723000);
	assert.equal(psTimeMs('1-00:00:01'), 86401000);
	assert.equal(psTimeMs('x'), undefined);
	assert.deepEqual(parsePsRows('  10     1   0:01.00 /Code Helper --type=renderer --x\n\n  11 2 0:05.00 /Code Helper --type=gpu-process\n'), [
		{ pid: 10, ppid: 1, ms: 1000, renderer: true },
		{ pid: 11, ppid: 2, ms: 5000, renderer: false },
	]);
});

test('processTimes: a Linux stat line, a name with spaces and brackets', () => {
	const line = '4242 (code (renderer) x) S 4100 4242 4100 0 -1 4194560 100 0 0 0 250 50 0 0 20 0 30 0 1 0';
	assert.deepEqual(parseProcStat(line), { pid: 4242, ppid: 4100, ms: 3000 });
	assert.equal(parseProcStat('garbage'), undefined);
});

test('processTimes: every process under the root counts, at any depth, the root itself not', () => {
	const rows = [
		{ pid: 1, ppid: 0, ms: 9 },
		{ pid: 2, ppid: 1, ms: 5 },
		{ pid: 3, ppid: 2, ms: 7 },
		{ pid: 4, ppid: 9, ms: 1 },
	];
	assert.deepEqual([...descendantTimes(rows, 1)], [[2, 5], [3, 7]]);
});

test('processTimes: a process that is not a renderer is no candidate, its children still are', () => {
	const rows = [
		{ pid: 2, ppid: 1, ms: 5, renderer: false },
		{ pid: 3, ppid: 2, ms: 7, renderer: true },
	];
	assert.deepEqual([...descendantTimes(rows, 1)], [[3, 7]]);
});

const reading = (at: number, times: [number, number][]) => ({ at, times: new Map(times) });

test('processTimes: the spinner stands out by its growth, also beside a busier process', () => {
	// 20 is the GPU at 150% all along, 10 the engine at 100% that spins 400 ms in the second second.
	const before = reading(0, [[10, 0], [20, 0], [30, 0]]);
	const quiet = reading(1000, [[10, 1000], [20, 1500], [30, 10]]);
	const spun = reading(2000, [[10, 2400], [20, 3000], [30, 20]]);
	assert.equal(spinner(before, quiet, spun, 200), 10);
});

test('processTimes: no spinner when nothing grew enough, or when the runner-up grew nearly as much', () => {
	const before = reading(0, [[10, 0], [20, 0]]);
	const quiet = reading(1000, [[10, 100], [20, 100]]);
	assert.equal(spinner(before, quiet, reading(2000, [[10, 250], [20, 200]]), 200), undefined);
	assert.equal(spinner(before, quiet, reading(2000, [[10, 500], [20, 450]]), 200), undefined);
	assert.equal(spinner(before, quiet, reading(2000, [[10, 700], [20, 400]]), 200), 10);
});
