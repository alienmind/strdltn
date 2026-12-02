import assert from 'node:assert/strict';
import test from 'node:test';
import { EngineWants } from './engineWants.ts';
import type { ToWebview } from './protocol.ts';

function wants(ready: boolean) {
	const sent: ToWebview[] = [];
	const state = { ready };
	return { sent, state, wants: new EngineWants((message) => sent.push(message), () => state.ready) };
}

test('engineWants: a change is sent once to a ready page, a repeat is not', () => {
	const { sent, wants: w } = wants(true);
	w.setMeters(true);
	w.setMeters(true);
	w.setSpectrum(['$lead']);
	w.setSpectrum(['$lead']);
	assert.deepEqual(sent, [{ type: 'meters', on: true }, { type: 'spectrum', chains: ['$lead'] }]);
});

test('engineWants: a page not ready yet gets everything wanted when it becomes ready', () => {
	const { sent, state, wants: w } = wants(false);
	w.setSpectrum(['$acid']);
	assert.deepEqual(sent, []);
	state.ready = true;
	w.replay(true, true);
	assert.deepEqual(sent, [{ type: 'activity', on: true }, { type: 'meters', on: true }, { type: 'spectrum', chains: ['$acid'] }]);
});

test('engineWants: after a replay the same state is not sent again', () => {
	const { sent, wants: w } = wants(true);
	w.replay(false, true);
	sent.length = 0;
	w.setMeters(true);
	w.setActivity(false);
	assert.deepEqual(sent, []);
});
