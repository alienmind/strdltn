import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BackStack } from './backStack.ts';

/** A browser with the page's first entry at 0. `left`: a Back at the first entry leaves the page. */
function browser(depth = 0) {
	const log: string[] = [];
	const page = { at: depth, last: depth, left: false };
	const stack = new BackStack({
		push: (to) => {
			assert.equal(to, page.at + 1);
			page.at = page.last = to;
		},
		go: (by) => queueMicrotask(() => {
			page.at += by;
			stack.arrived(page.at);
		}),
		later: () => {},
	}, depth);
	const back = () => {
		if (!page.at) return void (page.left = true);
		stack.arrived(--page.at);
	};
	const open = (name: string) => stack.add(() => void log.push(name));
	const settled = async () => {
		stack.settle();
		await Promise.resolve();
	};
	return { log, page, stack, back, open, settled };
}

test('Back undoes the last step, one at a time, and then leaves', () => {
	const { log, page, back, open } = browser();
	open('devices');
	open('dialog');
	back();
	assert.deepEqual(log, ['dialog']);
	back();
	assert.deepEqual(log, ['dialog', 'devices']);
	assert.equal(page.left, false);
	back();
	assert.equal(page.left, true);
});

test('a button of the page goes one step back, and the entry of the browser follows', async () => {
	const { log, page, stack, back, open, settled } = browser();
	open('devices');
	stack.add(() => false);
	stack.undo();
	assert.deepEqual(log, ['devices'], 'a step that was gone already takes the one before it along');
	assert.equal(stack.size, 0);
	await settled();
	assert.equal(page.at, 0);
	stack.undo();
	back();
	assert.equal(page.left, true);
});

test('an entry that is no step is taken back by itself', async () => {
	const { log, page, stack, open, settled } = browser();
	open('devices');
	page.at++;
	stack.stray();
	await settled();
	assert.deepEqual([page.at, stack.size, log], [1, 1, []]);
});

test('a dialog closed by its cross leaves no Back that does nothing', async () => {
	const { log, page, back, open, settled } = browser();
	open('clip');
	const gone = open('dialog');
	gone();
	await settled();
	assert.equal(page.at, 1);
	back();
	assert.deepEqual(log, ['clip']);
});

test('a step that follows at once takes the entry of the one that went', async () => {
	const { log, page, back, open, settled } = browser();
	open('menu')();
	open('dialog');
	assert.equal(page.last, 1);
	await settled();
	assert.equal(page.at, 1);
	back();
	assert.deepEqual(log, ['dialog']);
});

test('a step opened while we go back gets its entry after that', async () => {
	const { log, page, stack, back, open } = browser();
	open('menu')();
	stack.settle();
	open('dialog');
	await Promise.resolve();
	assert.equal(page.at, 1);
	back();
	assert.deepEqual(log, ['dialog']);
});

test('a swipe that also closes the menu by its touch does not go back twice', () => {
	const { log, page, back, open } = browser();
	open('devices');
	const gone = open('menu');
	gone();
	back();
	assert.deepEqual(log, []);
	assert.equal(page.at, 1);
});

test('a step with nothing left to undo takes the one before it along', async () => {
	const { log, page, stack, back, open, settled } = browser();
	open('clips');
	open('devices');
	stack.add(() => false);
	back();
	assert.deepEqual(log, ['devices']);
	await settled();
	assert.equal(page.at, 1);
});

test('after a reload the entries of before are taken back', async () => {
	const { page, settled } = browser(3);
	await settled();
	assert.equal(page.at, 0);
});

test('Forward has nothing to go to', async () => {
	const { log, page, stack, back, open, settled } = browser();
	open('devices');
	back();
	page.at = 1;
	stack.arrived(1);
	await settled();
	assert.equal(page.at, 0);
	assert.deepEqual(log, ['devices']);
});
