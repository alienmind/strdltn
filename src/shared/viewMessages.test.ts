import assert from 'node:assert/strict';
import test from 'node:test';
import { viewMessageProblem } from './viewMessages.ts';

test('the messages the views send pass', () => {
	const good: [Parameters<typeof viewMessageProblem>[0], unknown][] = [
		['rack', { type: 'rackKnob', changes: [{ card: 'lpf', param: 'cutoff', value: 800 }], phase: 'end', chain: 0 }],
		['rack', { type: 'rackStep', change: { row: 0, step: 3 }, clip: 'A' }],
		['rack', { type: 'rackStep', change: { row: 0, euclid: { k: 3, n: 8, r: -1 } } }],
		['rack', { type: 'rackStep', change: { empty: true }, chain: 1 }],
		['rack', { type: 'rackSpectrum', on: true }],
		['rack', { type: 'rackPin', card: 'lpf', param: 'lpf', chain: -1 }],
		['rack', { type: 'rackShare', request: { first: 0, last: 1, texts: ['.lpf(1)', '.room(1)'], name: 'dark', args: [{ call: 0, number: 0, name: 'freq' }] }, chain: 0 }],
		['mixer', { type: 'slider', index: 2, value: '-0.25' }],
		['mixer', { type: 'lfo', slider: 0, lfo: { shape: 'sine', period: 0.25, min: 0, max: 1 } }],
		['mixer', { type: 'macroEdit', macro: 0, remove: true, key: 'bass.lpf' }],
		['controls', { type: 'tempo' }],
		['controls', { type: 'tempo', bpm: 137.5 }],
		['controls', { type: 'songScale', action: 'set', value: 'F#3:harmonic minor' }],
		['arrangement', { type: 'automationPoints', key: 'VOL', points: [[0, 0.2, 0.5], [4, 1]] }],
		['arrangement', { type: 'clipEdit', chain: 1, gesture: { op: 'rename', key: 'A', to: 'B' } }],
		['clip', { type: 'notes', notes: [{ start: 0, length: 0.25, pitch: 48, velocity: 1, chance: 1 }], velocity: false }],
		['clip', { type: 'drums', drums: { steps: 16, rows: [{ sound: 'bd', hits: [1, 0, 0.5] }], merged: true } }],
		['clip', { type: 'record', on: true, snap: 16 }],
	];
	for (const [view, message] of good) assert.equal(viewMessageProblem(view, message), undefined, JSON.stringify(message));
});

test('a message that would write something wrong into the song is named', () => {
	const bad: [Parameters<typeof viewMessageProblem>[0], unknown, string][] = [
		['rack', { type: 'rackSlope', slope: "24db').gain(9" }, 'rackSlope: wrong slope'],
		['rack', { type: 'rackKnob', changes: null, phase: 'end' }, 'rackKnob: wrong changes'],
		['rack', { type: 'rackKnob', changes: [{ card: 'lpf', param: 'cutoff', value: NaN }], phase: 'move' }, 'rackKnob: wrong changes'],
		['rack', { type: 'rackOrder', order: null }, 'rackOrder: wrong order'],
		['rack', { type: 'rackShare', request: { first: 0, last: 1, texts: 'all', name: 'dark', args: [] } }, 'rackShare: wrong request'],
		['rack', { type: 'rackPutBack', card: 'o0', chain: 0.5 }, 'rackPutBack: wrong chain'],
		['rack', { type: 'rackStep', change: { row: 0, euclid: { k: 3.5, n: 8, r: 0 } } }, 'rackStep: wrong change'],
		['mixer', { type: 'slider', index: 0, value: '1); alert(1' }, 'slider: wrong value'],
		['mixer', { type: 'slider', index: 0, value: 'NaN' }, 'slider: wrong value'],
		['controls', { type: 'songScale', action: 'set', value: 'C:minor"; x("' }, 'songScale: wrong value'],
		['controls', { type: 'tempo', bpm: 1_000_000_000 }, 'tempo: wrong bpm'],
		['arrangement', { type: 'automationPoints', key: 'VOL', points: [3, 4] }, 'automationPoints: wrong points'],
		['arrangement', { type: 'automationPoints', key: 'VOL', points: [null] }, 'automationPoints: wrong points'],
		['clip', { type: 'record', on: true, snap: NaN }, 'record: wrong snap'],
		['clip', { type: 'notes', notes: [{ start: 0, length: 1, pitch: undefined, velocity: 1, chance: 1 }], velocity: false }, 'notes: wrong notes'],
	];
	for (const [view, message, problem] of bad) assert.equal(viewMessageProblem(view, message), problem);
});
