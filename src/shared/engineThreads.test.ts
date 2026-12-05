import assert from 'node:assert/strict';
import test from 'node:test';
import { engineThreadLines, pageAudioThread, priorityName, renamedAudioThread } from './engineThreads.ts';

test('the block lists each process with an audio thread, audio and main thread first, and what was raised', () => {
	const lines = engineThreadLines(
		[
			{ pid: 7, tid: 30, name: 'Compositor', priority: 0 },
			{ pid: 7, tid: 20, name: 'CrRendererMain', priority: 2 },
			{ pid: 7, tid: 40, name: 'Semi-Realtime AudioWorklet thread', priority: 15 },
			{ pid: 9, tid: 50, name: 'CrRendererMain', priority: 0 },
			{ pid: 7, tid: 60, name: '' },
		],
		new Set([40, 20]),
	);
	assert.equal(lines[0], 'engine threads (process 7):');
	assert.match(lines[1] ?? '', /^ {2}tid 40 +Semi-Realtime AudioWorklet thread +TimeCritical +raised by strdltn$/);
	assert.match(lines[2] ?? '', /^ {2}tid 20 +CrRendererMain +Highest +raised by strdltn$/);
	assert.match(lines[3] ?? '', /^ {2}tid 30 +Compositor +Normal$/);
	assert.match(lines[4] ?? '', /^ {2}tid 60 +\(no name\) +not readable$/);
	assert.equal(lines.length, 5, 'the process without an audio thread is not listed');
});

test('a long process is cut, a renamed audio thread is a warning, none at all is one line', () => {
	const many = Array.from({ length: 45 }, (_, i) => ({ pid: 1, tid: 100 + i, name: i === 0 ? 'AudioWorklet thread v2' : `w${i}`, priority: 0 }));
	const lines = engineThreadLines(many, new Set(), 40);
	assert.ok(lines.includes('  ... 5 more threads'));
	assert.ok(lines.at(-1)?.startsWith('  warning: thread 100 is named "AudioWorklet thread v2"'));
	assert.equal(engineThreadLines([{ pid: 1, tid: 2, name: 'CrRendererMain' }], new Set()).length, 1);
	assert.equal(renamedAudioThread('Realtime AudioWorklet thread'), false);
	assert.equal(renamedAudioThread('Semi-Realtime AudioWorklet thread'), false);
	assert.equal(renamedAudioThread('Compositor'), false);
	assert.equal(priorityName(15), 'TimeCritical');
	assert.equal(priorityName(7), '7');
});

test('on Linux the block takes the cut names, the main thread by its id, and the level as text', () => {
	const lines = engineThreadLines(
		[
			{ pid: 4000, tid: 4010, name: 'Compositor', label: 'nice 0' },
			{ pid: 4000, tid: 4000, name: 'code-oss', label: 'SCHED_RR 7' },
			{ pid: 4000, tid: 4020, name: 'Semi-Realtime A', label: 'SCHED_RR 8' },
		],
		new Set([4020, 4000]),
	);
	assert.equal(lines[0], 'engine threads (process 4000):');
	assert.match(lines[1] ?? '', /^ {2}tid 4020 +Semi-Realtime A +SCHED_RR 8 +raised by strdltn$/);
	assert.match(lines[2] ?? '', /^ {2}tid 4000 +code-oss +SCHED_RR 7 +raised by strdltn$/);
	assert.equal(lines.length, 4, 'no warning for the cut name');
});

test("the engine page's audio thread: the real-time one first, with its level and its renderer's main thread", () => {
	const semi = { pid: 3, tid: 31, name: 'Semi-Realtime AudioWorklet thread', priority: 2 };
	const real = { pid: 4, tid: 41, name: 'Realtime AudioWorklet thread', priority: 15 };
	const main = (pid: number) => ({ pid, tid: 500 + pid, name: 'CrRendererMain', priority: pid === 4 ? 0 : 2 });
	assert.deepEqual(pageAudioThread([semi, main(3), real, main(4)]), { name: 'Realtime AudioWorklet thread', level: 'TimeCritical', main: { name: 'CrRendererMain', level: 'Normal' } });
	assert.deepEqual(pageAudioThread([{ ...semi, priority: undefined, label: 'SCHED_RR 8' }]), { name: 'Semi-Realtime AudioWorklet thread', level: 'SCHED_RR 8' });
	// Linux: the main thread keeps the process's name and its tid is the pid.
	const linux = [{ pid: 9, tid: 90, name: 'Realtime AudioW', label: 'SCHED_RR 10' }, { pid: 9, tid: 9, name: 'code', label: 'SCHED_IDLE nice 0' }];
	assert.deepEqual(pageAudioThread(linux)?.main, { name: 'code', level: 'SCHED_IDLE nice 0' });
	assert.equal(pageAudioThread([]), undefined);
});
