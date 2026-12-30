import assert from 'node:assert/strict';
import { test } from 'node:test';
import { disposable, Signal, together } from './signal.ts';

test('a listener hears events until it is disposed', () => {
	const signal = new Signal<number>();
	const heard: number[] = [];
	const listening = signal.on((value) => heard.push(value));
	signal.fire(1);
	listening.dispose();
	signal.fire(2);
	assert.deepEqual(heard, [1]);
});

test('a listener that throws does not keep the event from the others', (t) => {
	const logged = t.mock.method(console, 'error', () => undefined);
	const signal = new Signal<void>();
	let heard = 0;
	signal.on(() => {
		throw new Error('broken');
	});
	signal.on(() => heard++);
	signal.fire();
	assert.equal(heard, 1);
	assert.equal(logged.mock.callCount(), 1);
});

test('the same listener added twice is heard twice, and each ends alone', () => {
	const signal = new Signal<void>();
	let heard = 0;
	const listener = () => heard++;
	const first = signal.on(listener);
	signal.on(listener);
	signal.fire();
	first.dispose();
	signal.fire();
	assert.equal(heard, 3);
});

test('a listener may end itself while the event is fired', () => {
	const signal = new Signal<void>();
	const heard: string[] = [];
	const own = signal.on(() => {
		heard.push('own');
		own.dispose();
	});
	signal.on(() => heard.push('other'));
	signal.fire();
	signal.fire();
	assert.deepEqual(heard, ['own', 'other', 'other']);
});

test('together ends all', () => {
	const ended: number[] = [];
	together(disposable(() => ended.push(1)), disposable(() => ended.push(2))).dispose();
	assert.deepEqual(ended, [1, 2]);
});
