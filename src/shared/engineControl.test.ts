import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepLast, readCommand } from './engineControl.ts';

test('the four commands are read', () => {
	assert.deepEqual(readCommand({ type: 'play', id: 1, code: 's("bd")' }), { type: 'play', id: 1, code: 's("bd")' });
	assert.deepEqual(readCommand({ type: 'stop', id: 2, extra: true }), { type: 'stop', id: 2 });
	assert.deepEqual(readCommand({ type: 'state', id: 3 }), { type: 'state', id: 3 });
	assert.deepEqual(readCommand({ type: 'measure', id: 4, bars: 8 }), { type: 'measure', id: 4, bars: 8 });
});

test('a command without its data, or without an id, is not one', () => {
	assert.equal(readCommand({ type: 'play', id: 1 }), undefined);
	assert.equal(readCommand({ type: 'measure', id: 1, bars: 0 }), undefined);
	assert.equal(readCommand({ type: 'measure', id: 1, bars: 1.5 }), undefined);
	assert.equal(readCommand({ type: 'stop' }), undefined);
	assert.equal(readCommand({ type: 'reboot', id: 1 }), undefined);
	assert.equal(readCommand('stop'), undefined);
	assert.equal(readCommand(null), undefined);
});

test('keepLast keeps the newest lines', () => {
	const lines = ['a', 'b'];
	keepLast(lines, 'c', 2);
	assert.deepEqual(lines, ['b', 'c']);
});
