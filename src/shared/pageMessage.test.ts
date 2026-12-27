import assert from 'node:assert/strict';
import test from 'node:test';
import { pageMessageProblem } from './pageMessage.ts';

test('the messages the page sends pass', () => {
	const good = [
		{ type: 'ready' },
		{ type: 'push', version: 0, updates: [{ client: 'a', changes: [3, [1, 'x']] }] },
		{ type: 'audio', kind: 'render', wav: new Uint8Array(4), seconds: 1.5 },
		{ type: 'cacheFiles', id: 1, base: 'https://x/', files: ['a.wav'] },
		{ type: 'firmwareStore', firmware: 'obervave', name: 'p1', data: null },
		{ type: 'dropItem', offset: 12, text: 'x' },
		{ type: 'toggleChain', chain: 0, button: 'solo' },
		{ type: 'knobLearnAt' },
	];
	for (const message of good) assert.equal(pageMessageProblem(message), undefined, message.type);
});

test('a message that writes and has a wrong shape is named', () => {
	assert.equal(pageMessageProblem(undefined), 'not an object');
	assert.equal(pageMessageProblem({}), 'no type');
	assert.equal(pageMessageProblem({ type: 'push', version: 1, updates: [{ client: 'a' }] }), 'push: wrong updates');
	assert.equal(pageMessageProblem({ type: 'push', version: -1, updates: [] }), 'push: wrong version');
	assert.equal(pageMessageProblem({ type: 'audio', kind: '../x', wav: new Uint8Array(1), seconds: 1 }), 'audio: wrong kind');
	assert.equal(pageMessageProblem({ type: 'cacheFiles', id: 1, base: 'https://x/', files: [{}] }), 'cacheFiles: wrong files');
	assert.equal(pageMessageProblem({ type: 'firmwareStore', firmware: 'a', name: 'b', data: 'text' }), 'firmwareStore: wrong data');
	assert.equal(pageMessageProblem({ type: 'toggleChain', chain: 0, button: 'constructor' }), 'toggleChain: wrong button');
});

test('a type named like an object method is not a check', () => {
	assert.equal(pageMessageProblem({ type: 'constructor' }), undefined);
});
