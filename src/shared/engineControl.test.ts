import assert from 'node:assert/strict';
import { test } from 'node:test';
import { enginePerf, keepLast, readCommand, readPlayResult, readQuestion, readReport } from './engineControl.ts';

test('the commands are read', () => {
	assert.deepEqual(readCommand({ type: 'play', id: 1, code: 's("bd")' }), { type: 'play', id: 1, code: 's("bd")' });
	// An edit from a view is heard at once; a timing that is none is dropped (the boundary).
	assert.deepEqual(readCommand({ type: 'play', id: 1, code: 'x', at: 'now' }), { type: 'play', id: 1, code: 'x', at: 'now' });
	assert.deepEqual(readCommand({ type: 'play', id: 1, code: 'x', at: 'soon' }), { type: 'play', id: 1, code: 'x' });
	assert.deepEqual(readCommand({ type: 'stop', id: 2, extra: true }), { type: 'stop', id: 2 });
	assert.deepEqual(readCommand({ type: 'state', id: 3 }), { type: 'state', id: 3 });
	assert.deepEqual(readCommand({ type: 'ping', id: 5 }), { type: 'ping', id: 5 });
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

test('the sounds of a song are read with their packs, cached or not', () => {
	const packs = [{ source: 'github:a/b' }, { source: 'github:c/d', cached: { map: { bd: ['bd.wav'] }, base: 'http://x/' } }];
	const samples = { kick: ['http://x/kick/1.wav'] };
	const firmware = [{ id: 'obervave', name: 'OBERVAVE', url: 'http://x/files/0/firmware/obervave.wasm' }];
	const firmwareCache = { 'https://a/b.wasm': 'http://x/files/0/.strdltn/cache/firmware/b.wasm' };
	const sounds = { samples, packs, firmware, firmwareCache };
	assert.deepEqual(readCommand({ type: 'sounds', id: 1, ...sounds }), { type: 'sounds', id: 1, ...sounds });
	assert.equal(readCommand({ type: 'sounds', id: 1, ...sounds, samples: { kick: [1] } }), undefined);
	assert.equal(readCommand({ type: 'sounds', id: 1, ...sounds, packs: [{ source: 'x', cached: { map: {} } }] }), undefined);
	assert.equal(readCommand({ type: 'sounds', id: 1, ...sounds, firmware: [{ id: 'x' }] }), undefined);
	assert.equal(readCommand({ type: 'sounds', id: 1, ...sounds, firmwareCache: { a: 1 } }), undefined);
	assert.equal(readCommand({ type: 'sounds', id: 1, samples: {} }), undefined);
});

test('what Code on stage shows is a command of its own', () => {
	const view = { show: true, text: 'x', anchor: 0, head: 1, theme: 't', fontFamily: 'f', fontSize: 14, playing: false };
	assert.deepEqual(readCommand({ type: 'code', id: 2, view }), { type: 'code', id: 2, view });
	assert.equal(readCommand({ type: 'code', id: 2, view: { show: true } }), undefined);
});

const state = { booted: true, started: false, cycle: 0, cps: 0.5, evaluations: 0, needsClick: false, visuals: true, audio: { state: 'running', sampleRate: 48000, baseLatency: 0.01, outputLatency: 0.02 }, failedFiles: [], warnings: [] };

test('a report is an answer with its id, or a state with the fields the host acts on', () => {
	assert.deepEqual(readReport({ type: 'answer', id: 3, result: { ok: true } }), { type: 'answer', id: 3, result: { ok: true } });
	assert.deepEqual(readReport({ type: 'state', state }), { type: 'state', state });
	assert.equal(readReport({ type: 'answer', id: '3' }), undefined);
	assert.equal(readReport({ type: 'state', state: { ...state, started: 'yes' } }), undefined);
	assert.equal(readReport({ type: 'state', state: { ...state, audio: undefined } }), undefined);
	assert.equal(readReport([]), undefined);
});

test('a clock report carries a clock that can be followed', () => {
	const clock = { cycle: 4.5, cps: 0.55, at: 1_700_000_000_000 };
	assert.deepEqual(readReport({ type: 'clock', clock }), { type: 'clock', clock });
	assert.equal(readReport({ type: 'clock', clock: { ...clock, cps: 0 } }), undefined);
	assert.equal(readReport({ type: 'clock' }), undefined);
});

test('a question of the page is the cached folder of a remote base', () => {
	assert.deepEqual(readQuestion({ type: 'cacheFiles', base: 'https://x/', files: ['a.wav'] }), { type: 'cacheFiles', base: 'https://x/', files: ['a.wav'] });
	assert.equal(readQuestion({ type: 'cacheFiles', base: 'https://x/', files: [1] }), undefined);
	assert.deepEqual(readQuestion({ type: 'emuWasm' }), { type: 'emuWasm' });
	assert.deepEqual(readQuestion({ type: 'firmwareStore', firmware: 'obervave' }), { type: 'firmwareStore', firmware: 'obervave' });
	assert.equal(readQuestion({ type: 'firmwareStore' }), undefined);
	assert.equal(readQuestion({ type: 'other' }), undefined);
});

test('an answer to play that is not one counts as a failed play', () => {
	assert.deepEqual(readPlayResult({ ok: true }), { ok: true });
	assert.deepEqual(readPlayResult({ ok: false, error: 'x', needsClick: true }), { ok: false, error: 'x', needsClick: true });
	assert.equal(readPlayResult(undefined).ok, false);
	assert.equal(readPlayResult({ ok: 'yes' }).ok, false);
});

test('keepLast keeps the newest lines', () => {
	const lines = ['a', 'b'];
	keepLast(lines, 'c', 2);
	assert.deepEqual(lines, ['b', 'c']);
});

test('a relayed message goes down and a post comes up only when it is one', () => {
	assert.deepEqual(readCommand({ type: 'relay', id: 7, message: { type: 'seek', cycle: 4 } }), { type: 'relay', id: 7, message: { type: 'seek', cycle: 4 } });
	assert.equal(readCommand({ type: 'relay', id: 7, message: { type: 'reset' } }), undefined);
	assert.deepEqual(readReport({ type: 'post', message: { type: 'midiPanic' } }), { type: 'post', message: { type: 'midiPanic' } });
	assert.equal(readReport({ type: 'post', message: { type: 'state' } }), undefined);
});

test('record and render carry their take, and a failed take comes back with its reason', () => {
	assert.deepEqual(readCommand({ type: 'record', id: 1, take: 3, on: true }), { type: 'record', id: 1, take: 3, on: true });
	assert.equal(readCommand({ type: 'record', id: 1, take: 0, on: true }), undefined);
	assert.deepEqual(readCommand({ type: 'render', id: 2, take: 4, code: 's("bd")', cycles: 8 }), { type: 'render', id: 2, take: 4, code: 's("bd")', cycles: 8 });
	assert.equal(readCommand({ type: 'render', id: 2, take: 4, code: 's("bd")', cycles: 0 }), undefined);
	assert.deepEqual(readReport({ type: 'take', take: 4, result: { ok: false, kind: 'render', error: 'stopped before the end' } }), { type: 'take', take: 4, result: { ok: false, kind: 'render', error: 'stopped before the end' } });
	// A file comes only by its own route, never in a JSON report.
	assert.equal(readReport({ type: 'take', take: 4, result: { ok: true, kind: 'render', wav: [1], peak: 0, seconds: 1 } }), undefined);
});

test("the page's output reads as a webview's for the performance check", () => {
	assert.deepEqual(enginePerf({ state: 'running', sampleRate: 48000, baseLatency: 0.01, outputLatency: 0.0404, underruns: 2, playedS: 95.6 }), { baseLatencyMs: 10, outputLatencyMs: 40, underruns: 2, playedS: 96 });
	assert.deepEqual(enginePerf({ state: 'running', sampleRate: 48000, baseLatency: null, outputLatency: null }), {});
	assert.deepEqual(enginePerf(undefined), {});
});
