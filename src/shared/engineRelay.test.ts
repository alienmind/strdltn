import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageMessageFor, readFromPage, readToPage } from './engineRelay.ts';

test('what changes a playing song is read for the page', () => {
	assert.deepEqual(readToPage({ type: 'seek', cycle: 12.5 }), { type: 'seek', cycle: 12.5 });
	assert.deepEqual(readToPage({ type: 'launch', section: 2 }), { type: 'launch', section: 2 });
	assert.deepEqual(readToPage({ type: 'launchClip', chain: 'bass', span: { start: 8, length: 4 }, extra: 1 }), { type: 'launchClip', chain: 'bass', span: { start: 8, length: 4 } });
	assert.deepEqual(readToPage({ type: 'limiter', on: true }), { type: 'limiter', on: true });
	assert.deepEqual(readToPage({ type: 'loadPads', part: '$kick', sounds: ['bd', 'sd'], bank: 'RolandTR909' }), { type: 'loadPads', part: '$kick', sounds: ['bd', 'sd'], bank: 'RolandTR909' });
	assert.equal(readToPage({ type: 'loadPads', part: '$kick', sounds: ['bd', 3] }), undefined);
	assert.deepEqual(readToPage({ type: 'tap', part: '$lead', sound: 'sine', note: 60 }), { type: 'tap', part: '$lead', sound: 'sine', note: 60 });
	assert.deepEqual(readToPage({ type: 'loadPads', part: '$lead', sounds: ['piano'], notes: [60, 62] }), { type: 'loadPads', part: '$lead', sounds: ['piano'], notes: [60, 62] });
	assert.deepEqual(readToPage({ type: 'preview', name: 'bd', index: 3, level: 0.35 }), { type: 'preview', name: 'bd', index: 3, level: 0.35 });
	assert.deepEqual(readToPage({ type: 'slider', id: 'slider_120', value: 0.4 }), { type: 'slider', id: 'slider_120', value: 0.4 });
	assert.deepEqual(readToPage({ type: 'midiIn', port: 'K', bytes: [176, 7, 64], at: 5 }), { type: 'midiIn', port: 'K', bytes: [176, 7, 64], at: 5 });
	assert.deepEqual(readToPage({ type: 'midiPorts', ports: { outputs: ['a'], inputs: [] } }), { type: 'midiPorts', ports: { outputs: ['a'], inputs: [] } });
	assert.deepEqual(readToPage({ type: 'midiMonitor' }), { type: 'midiMonitor' });
	assert.deepEqual(readToPage({ type: 'take', ask: { do: 'start', section: 1, bars: 4 } }), { type: 'take', ask: { do: 'start', section: 1, bars: 4 } });
	assert.equal(readToPage({ type: 'take', ask: { do: 'start', section: 1 } }), undefined);
});

test('a message for the page with a wrong field is not one', () => {
	assert.equal(readToPage({ type: 'seek', cycle: 'x' }), undefined);
	assert.equal(readToPage({ type: 'launch', section: 1.5 }), undefined);
	assert.equal(readToPage({ type: 'launchClip', chain: 'bass', span: { start: 1 } }), undefined);
	assert.equal(readToPage({ type: 'midiIn', port: 'K', bytes: [300] }), undefined);
	assert.equal(readToPage({ type: 'play' }), undefined);
	assert.equal(readToPage('seek'), undefined);
});

test('what the page says for the views is read for the host', () => {
	assert.deepEqual(readFromPage({ type: 'jump', state: 'landed', section: 1, at: 9, to: 16 }), { type: 'jump', state: 'landed', section: 1, at: 9, to: 16 });
	assert.deepEqual(readFromPage({ type: 'clipLaunches', launches: [{ chain: 'bass', at: 9, section: 2 }] }), { type: 'clipLaunches', launches: [{ chain: 'bass', at: 9, section: 2 }] });
	assert.deepEqual(readFromPage({ type: 'midiOut', events: [{ port: 'x', bytes: [144, 60, 100], at: 1 }] }), { type: 'midiOut', events: [{ port: 'x', bytes: [144, 60, 100], at: 1 }] });
	assert.deepEqual(readFromPage({ type: 'midiPanic' }), { type: 'midiPanic' });
	assert.equal(readFromPage({ type: 'jump', state: 'gone', section: 1, at: 9, to: 16 }), undefined);
	assert.equal(readFromPage({ type: 'midiOut', events: [{ bytes: [1], at: 'now' }] }), undefined);
	assert.equal(readFromPage({ type: 'push' }), undefined);
});

test('the page takes the moves of the playing song, and a launch only once', () => {
	assert.deepEqual(pageMessageFor({ type: 'seek', cycle: 3 }), { type: 'seek', cycle: 3 });
	assert.deepEqual(pageMessageFor({ type: 'launchClip', chain: 'a' }), { type: 'launchClip', chain: 'a' });
	assert.equal(pageMessageFor({ type: 'launchClip', chain: 'a', at: 9 }), undefined);
	assert.equal(pageMessageFor({ type: 'play' }), undefined);
	assert.equal(pageMessageFor({ type: 'sliderValue', index: 0, from: 3, value: '0.5' }), undefined);
});

test("a firmware's knob and the streams a view reads go to the page", () => {
	assert.deepEqual(pageMessageFor({ type: 'device', request: { action: 'param', key: 'obervave@1', index: 2, value: 0.5 } }), { type: 'device', request: { action: 'param', key: 'obervave@1', index: 2, value: 0.5 } });
	assert.deepEqual(readToPage({ type: 'device', request: { action: 'control', key: 'x@1', event: 3, id: 1, down: 1, value: 0 } })?.type, 'device');
	assert.equal(readToPage({ type: 'device', request: { action: 'control', key: 'x@1', event: 5, id: 1, down: 1, value: 0 } }), undefined);
	assert.equal(readToPage({ type: 'device', request: { action: 'draw', key: 'x@1' } }), undefined);
	assert.deepEqual(pageMessageFor({ type: 'meters', on: true }), { type: 'meters', on: true });
	assert.deepEqual(pageMessageFor({ type: 'meters', on: true, parts: ['$bass', '$#0'] }), { type: 'meters', on: true, parts: ['$bass', '$#0'] });
	assert.equal(readToPage({ type: 'meters', on: true, parts: [3] }), undefined);
	assert.deepEqual(pageMessageFor({ type: 'spectrum', chains: ['$lead'] }), { type: 'spectrum', chains: ['$lead'] });
	assert.deepEqual(pageMessageFor({ type: 'spectrum' }), { type: 'spectrum' });
});

test("the page's firmwares, meters, spectrum and stored files are read for the host", () => {
	const device = { key: 'obervave@1', id: 'obervave', orbit: 1, params: [{ index: 0 }] };
	assert.deepEqual(readFromPage({ type: 'devices', devices: [device] }), { type: 'devices', devices: [device] });
	assert.equal(readFromPage({ type: 'devices', devices: [{ key: 'x' }] }), undefined);
	assert.deepEqual(readFromPage({ type: 'scopes', scopes: [{ chain: 'a', level: 0.5, peak: [-3, null] }] })?.type, 'scopes');
	assert.equal(readFromPage({ type: 'scopes', scopes: [{ chain: 'a', level: 0.5, peak: [-3] }] }), undefined);
	assert.deepEqual(readFromPage({ type: 'spectrum', chain: '$a', bins: [1, 2], wave: [3] }), { type: 'spectrum', chain: '$a', bins: [1, 2], wave: [3] });
	const hits = [{ sound: 'bd', cycle: 2.5, wait: 80 }];
	assert.deepEqual(readFromPage({ type: 'hits', chain: '$a', hits }), { type: 'hits', chain: '$a', hits });
	assert.equal(readFromPage({ type: 'hits', chain: '$a', hits: [{ sound: 'bd' }] }), undefined);
	const load = { id: '1', what: 'RolandTR909', done: 1, total: 2, failed: [] };
	assert.deepEqual(readFromPage({ type: 'padLoad', load }), { type: 'padLoad', load });
	assert.equal(readFromPage({ type: 'padLoad', load: { ...load, failed: 1 } }), undefined);
	const stored = readFromPage({ type: 'firmwareStore', firmware: 'f', name: 'n', data: { $bytes: 'AQI=' } });
	assert.deepEqual(stored, { type: 'firmwareStore', firmware: 'f', name: 'n', data: new Uint8Array([1, 2]) });
	assert.deepEqual(readFromPage({ type: 'firmwareStore', firmware: 'f', name: 'n', data: null }), { type: 'firmwareStore', firmware: 'f', name: 'n', data: null });
	assert.equal(readFromPage({ type: 'firmwareStore', firmware: 'f', name: 'n', data: [1, 2] }), undefined);
	assert.deepEqual(readFromPage({ type: 'showCode', on: false }), { type: 'showCode', on: false });
});
