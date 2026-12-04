import assert from 'node:assert/strict';
import test from 'node:test';
import { CONTROL_QUIET_MS, handoverCycle, type RenderAheadInput, renderAheadVerdict, segmentDue, spliceJump, wholeSongLive } from './renderAhead.ts';

const base: RenderAheadInput = { enabled: true, quantize: '1bar', songLive: undefined, recording: false, lastControlMs: undefined, nowMs: 100_000 };

test('render-ahead runs with a quantization and nothing live', () => {
	assert.equal(renderAheadVerdict(base).mode, 'render');
	assert.equal(renderAheadVerdict({ ...base, quantize: '1/16T' }).mode, 'render');
});

test('it falls back to real time for each live thing', () => {
	assert.equal(renderAheadVerdict({ ...base, enabled: false }).mode, 'live');
	assert.equal(renderAheadVerdict({ ...base, quantize: 'none' }).mode, 'live');
	assert.equal(renderAheadVerdict({ ...base, songLive: 'the song sends MIDI out (.midi)' }).reason, 'the song sends MIDI out (.midi)');
	assert.equal(renderAheadVerdict({ ...base, recording: true }).mode, 'live');
});

test('a moved control keeps the song real time for the quiet period after the last move', () => {
	assert.equal(renderAheadVerdict({ ...base, lastControlMs: base.nowMs - 10 }).mode, 'live');
	assert.equal(renderAheadVerdict({ ...base, lastControlMs: base.nowMs - CONTROL_QUIET_MS + 1 }).mode, 'live');
	assert.equal(renderAheadVerdict({ ...base, lastControlMs: base.nowMs - CONTROL_QUIET_MS }).mode, 'render');
});

test('the code says when the whole song must be real time', () => {
	assert.equal(wholeSongLive('$: s("bd")'), undefined);
	assert.match(wholeSongLive('$: note("c").midi("IAC")') ?? '', /MIDI out/);
	assert.match(wholeSongLive('$: note("c").s("vibefm1:obervave")') ?? '', /firmware/);
	assert.match(wholeSongLive("firmware('https://x/a.wasm')") ?? '', /firmware/);
	assert.match(wholeSongLive('const k = await midikeys()') ?? '', /keyboard/);
	assert.match(wholeSongLive("$: note(\"c\").midiin('all')") ?? '', /keyboard/);
	assert.match(wholeSongLive('const cc = await midin("x")') ?? '', /CC/);
});

test('the next segment is due while the one before it is heard', () => {
	assert.equal(segmentDue(10, 8.5, 1.8), true);
	assert.equal(segmentDue(10, 8.1, 1.8), false);
});

test('a switch to real time waits for what is rendered', () => {
	assert.equal(handoverCycle(12.25, 11.4), 12.25);
	assert.equal(handoverCycle(11, 11.4), 11.4);
});

test('spliceJump finds a click at a splice and none in a smooth wave', () => {
	const wave = Float32Array.from({ length: 4800 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 440 * i) / 48000));
	const smooth = spliceJump(wave, 2400);
	assert.ok(smooth.splice <= smooth.elsewhere + 1e-6);
	const clicked = wave.slice();
	for (let i = 2400; i < clicked.length; i++) clicked[i] = 0;
	const click = spliceJump(clicked, 2400);
	assert.ok(click.splice > 0, 'a cut to silence jumps');
});
