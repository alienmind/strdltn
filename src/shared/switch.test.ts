import assert from 'node:assert/strict';
import test from 'node:test';
import { Switch } from './switch.ts';

test('a switch tells its listeners and keeps the new state only when the state changes', () => {
	const kept: boolean[] = [];
	const heard: boolean[] = [];
	const guard = new Switch(false, (on) => kept.push(on));
	guard.onChange((on) => heard.push(on));
	guard.set(false);
	guard.set(true);
	guard.set(true);
	guard.set(false);
	assert.equal(guard.on, false);
	assert.deepEqual(kept, [true, false]);
	assert.deepEqual(heard, [true, false]);
});
