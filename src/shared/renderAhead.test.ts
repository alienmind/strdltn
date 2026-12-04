import assert from 'node:assert/strict';
import test from 'node:test';
import { blockFrames, CONTROL_QUIET_MS, handoverCycle, keepsUp, onFrame, renderStrain, type RenderAheadInput, renderAheadVerdict, segmentDue, spliceJump, wholeSongLive } from './renderAhead.ts';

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

test('blocks placed from a zero on a frame follow each other with no gap and no overlap', () => {
	const rate = 48000;
	const zero = onFrame(123.456789, rate);
	assert.equal(Number.isInteger(zero * rate), true);
	let end: number | undefined;
	for (let frame = 0; frame < 4096 * 500; frame += 4096) {
		const block = blockFrames(zero, frame, 4096, rate);
		if (end !== undefined) assert.equal(block.start, end);
		end = block.end;
	}
});

test('a continuous render cut into blocks and joined again has no step at the joins', () => {
	// One rendered stream (a decaying 440 Hz tone, as a ringing note) in blocks of 4096, laid back to back by their frames.
	const rate = 48000;
	const stream = Float32Array.from({ length: 4096 * 6 }, (_, i) => Math.exp(-i / 20000) * Math.sin((2 * Math.PI * 440 * i) / rate));
	const joined = new Float32Array(stream.length);
	for (let frame = 0; frame < stream.length; frame += 4096) joined.set(stream.subarray(frame, frame + 4096), blockFrames(0, frame, 4096, rate).start);
	for (let join = 4096; join < stream.length; join += 4096) {
		const { splice, elsewhere } = spliceJump(joined, join, 2);
		assert.ok(splice <= elsewhere + 1e-6, `join at ${join}: ${splice} against ${elsewhere}`);
	}
});

test('the renderer is short of time when blocks came late or less than half a segment is left', () => {
	assert.equal(renderStrain(0, 2, 1.8), 0);
	assert.equal(renderStrain(0, 0.8, 1.8), 1);
	assert.equal(renderStrain(3, 2, 1.8), 3);
});

test('the renderer keeps up unless the last two segments each took most of their own length', () => {
	assert.equal(keepsUp([], 1800), true);
	assert.equal(keepsUp([2000], 1800), true);
	assert.equal(keepsUp([300, 2000], 1800), true);
	assert.equal(keepsUp([300, 1700, 1650], 1800), false);
	assert.equal(keepsUp([2273, 3323], 1804), false);
});
