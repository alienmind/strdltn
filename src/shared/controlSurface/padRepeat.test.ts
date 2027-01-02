import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PadRepeat } from './padRepeat.ts';

/** Time that moves only when it is told to. */
function fake() {
	let now = 100;
	let waiting: { at: number; run: () => void }[] = [];
	return {
		timers: {
			now: () => now,
			after: (ms: number, run: () => void) => {
				const one = { at: now + ms / 1000, run };
				waiting.push(one);
				return () => void (waiting = waiting.filter((other) => other !== one));
			},
		},
		now: () => now,
		pass: (seconds: number) => {
			const end = now + seconds;
			for (let next = waiting.sort((a, b) => a.at - b.at)[0]; next && next.at <= end; next = waiting.sort((a, b) => a.at - b.at)[0]) {
				waiting = waiting.filter((other) => other !== next);
				now = next.at;
				next.run();
			}
			now = end;
		},
	};
}

test('a held pad plays at once and then on the steps of the song', () => {
	const time = fake();
	// Half a cycle a second, and the pad comes a third of a sixteenth late.
	const position = () => (time.now() - 100) * 0.5 + 1 / 48;
	const repeat = new PadRepeat(() => ({ position: position(), cps: 0.5 }), time.timers);
	const at: number[] = [];
	const play = () => void at.push(Math.round(position() * 16 * 100) / 100);
	repeat.press('a', play);
	time.pass(1);
	assert.equal(at.length, 1, 'one hit while Repeat is off');
	repeat.release('a');
	repeat.button(true);
	repeat.button(false);
	at.length = 0;
	repeat.press('a', play);
	time.pass(0.5);
	repeat.release('a');
	time.pass(1);
	assert.deepEqual(at, [8.33, 9, 10, 11, 12], 'the hand, then each sixteenth, and nothing once it is let go');
});

test('while the song stands the steps count from the hand, in the rate of the button', () => {
	const time = fake();
	const repeat = new PadRepeat(() => ({ position: undefined, cps: 0.5 }), time.timers);
	repeat.button(true);
	repeat.button(false);
	repeat.rate = 8;
	let hits = 0;
	repeat.press('a', () => void hits++);
	repeat.press('b', () => void hits++);
	time.pass(1.01);
	assert.equal(hits, 2 + 4 * 2, 'four eighths in a second, for both pads');
});

test('Repeat held long is on only while it is held, and ends what repeats', () => {
	const time = fake();
	const repeat = new PadRepeat(() => ({ position: undefined, cps: 0.5 }), time.timers);
	let hits = 0;
	repeat.button(true);
	repeat.press('a', () => void hits++);
	time.pass(1);
	repeat.button(false);
	assert.equal(repeat.on, false);
	const before = hits;
	time.pass(1);
	assert.equal(hits, before);
});
