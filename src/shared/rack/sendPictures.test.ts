import assert from 'node:assert/strict';
import test from 'node:test';
import { readRack } from './read.ts';
import { decibelHeight, delaySettings, delayTaps, reverbTail, roomSettings } from './sendPictures.ts';

const card = (code: string, kind: string) => readRack(code, 0)!.cards.find((c) => c.kind === kind)!;

test('the delay counts in seconds with delaytime, else in cycles with delaysync, with superdough\'s defaults', () => {
	assert.deepEqual(delaySettings(card('$a: s("bd").delay(.5).delaytime(.25).delayfeedback(.6)\n', 'delay')), { mix: 0.5, feedback: 0.6, time: 0.25, unit: 'seconds' });
	assert.deepEqual(delaySettings(card('$a: s("bd").delay(.4)\n', 'delay')), { mix: 0.4, feedback: 0.5, time: 3 / 16, unit: 'cycles' });
	assert.equal(delaySettings(card('$a: s("bd").delay(.4).delaysync(.25)\n', 'delay')).time, 0.25);
	// superdough clamps the feedback below 1.
	assert.equal(delaySettings(card('$a: s("bd").delay(.4).delayfeedback(2)\n', 'delay')).feedback, 0.98);
});

test('the taps are the hit, then the mix, each next one feedback times the last', () => {
	assert.deepEqual(delayTaps({ mix: 0.5, feedback: 0.5, time: 0.25, unit: 'seconds' }, 4), [1, 0.5, 0.25, 0.125]);
	assert.deepEqual(delayTaps({ mix: 0, feedback: 0.5, time: 0.25, unit: 'seconds' }, 3), [1, 0, 0]);
});

test('the reverb reads its mix, size and fade, with superdough\'s 2 s and 0.1 s', () => {
	assert.deepEqual(roomSettings(card('$a: s("bd").room(.6).size(4).roomfade(.5)\n', 'room')), { mix: 0.6, size: 4, fade: 0.5 });
	assert.deepEqual(roomSettings(card('$a: s("bd").room(.3)\n', 'room')), { mix: 0.3, size: 2, fade: 0.1 });
});

test('a level is a height on 60 dB: full is 1, 60 dB down and silence are 0', () => {
	assert.equal(decibelHeight(1), 1);
	assert.ok(Math.abs(decibelHeight(0.001)) < 1e-12);
	assert.ok(Math.abs(decibelHeight(0.1) - 2 / 3) < 1e-12);
	assert.equal(decibelHeight(0), 0);
	assert.equal(decibelHeight(1e-6), 0);
});

test('the tail rises over the fade, is 60 dB down at the size and stops at one and a half times it', () => {
	const tail = reverbTail({ mix: 1, size: 2, fade: 0.5 }, 4, 9);
	assert.equal(tail[0], 0);
	// 0.5 s: the fade is over.
	assert.ok(Math.abs(tail[1]! - 1000 ** -0.25) < 1e-9);
	// 2 s: 60 dB down.
	assert.ok(Math.abs(tail[4]! - 0.001) < 1e-9);
	// Past 3 s: nothing.
	assert.equal(tail[7], 0);
	assert.equal(reverbTail({ mix: 0.5, size: 2, fade: 0 }, 4, 9)[0], 0.5);
});
