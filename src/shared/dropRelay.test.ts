import assert from 'node:assert/strict';
import test from 'node:test';
import { DropRelay, RELAY_MS } from './dropRelay.ts';

function relay() {
	let now = 1000;
	const r = new DropRelay(() => now);
	let drops = 0;
	const drop = () => drops++;
	return { r, drop, drops: () => drops, wait: (ms: number) => (now += ms) };
}

test('a drag let go outside the Browser drops where the pointer comes in, in either order', () => {
	const a = relay();
	a.r.start();
	a.wait(500);
	a.r.end(true);
	a.wait(5);
	assert.equal(a.r.enter(a.drop), true);
	assert.equal(a.drops(), 1);

	const b = relay();
	b.r.start();
	b.wait(500);
	b.r.enter(b.drop);
	b.wait(5);
	assert.equal(b.r.end(true), true);
	assert.equal(b.drops(), 1);
});

test('a drag let go in the Browser, or late, or entered without a drag, drops nothing', () => {
	const inside = relay();
	inside.r.start();
	inside.r.enter(inside.drop);
	inside.r.end(false);
	inside.r.enter(inside.drop);
	assert.equal(inside.drops(), 0);

	const late = relay();
	late.r.start();
	late.r.end(true);
	late.wait(RELAY_MS + 1);
	late.r.enter(late.drop);
	assert.equal(late.drops(), 0);

	const none = relay();
	none.r.enter(none.drop);
	none.r.end(true);
	none.r.enter(none.drop);
	assert.equal(none.drops(), 0);
});

test('one drag drops once', () => {
	const a = relay();
	a.r.start();
	a.r.end(true);
	a.r.enter(a.drop);
	a.r.enter(a.drop);
	assert.equal(a.drops(), 1);
});
