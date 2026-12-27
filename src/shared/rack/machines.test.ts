import assert from 'node:assert/strict';
import test from 'node:test';
import { FRONT, machineOf, MACHINES } from './machines.ts';

test('machineOf finds a machine by its bank, in any case, and by its short name', () => {
	assert.equal(machineOf('RolandTR909')?.model, 'TR-909');
	assert.equal(machineOf('rolandtr909')?.bank, 'RolandTR909');
	assert.equal(machineOf('tr808')?.model, 'TR-808');
	assert.equal(machineOf('LM1')?.maker, 'Linn');
	assert.equal(machineOf('Compurhythm78')?.model, 'CR-78');
	assert.equal(machineOf('piano'), undefined);
	assert.equal(machineOf(undefined), undefined);
	assert.equal(machineOf('constructor'), undefined);
});

test('every part of every front is inside it', () => {
	assert.equal(Object.keys(MACHINES).length, 71);
	for (const [bank, { parts }] of Object.entries(MACHINES)) {
		assert.ok(parts.length > 0, bank);
		for (const part of parts) assert.ok(part.x >= 0 && part.y >= 0 && part.x + part.w <= FRONT.w && part.y + part.h <= FRONT.h, `${bank} ${part.is}`);
	}
});
