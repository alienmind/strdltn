import assert from 'node:assert/strict';
import test from 'node:test';
import { readSmf, readVlq, tempo, trackName, vlq, writeSmf } from './smf.ts';
import { must } from './must.ts';

test('variable-length quantities as the SMF spec lists them', () => {
	const cases: [number, number[]][] = [
		[0, [0x00]],
		[0x40, [0x40]],
		[0x7f, [0x7f]],
		[0x80, [0x81, 0x00]],
		[0x2000, [0xc0, 0x00]],
		[0x3fff, [0xff, 0x7f]],
		[0x4000, [0x81, 0x80, 0x00]],
		[0x1fffff, [0xff, 0xff, 0x7f]],
		[0x200000, [0x81, 0x80, 0x80, 0x00]],
		[0x0fffffff, [0xff, 0xff, 0xff, 0x7f]],
	];
	for (const [n, bytes] of cases) {
		assert.deepEqual(vlq(n), bytes, `vlq(${n})`);
		assert.deepEqual(readVlq(Uint8Array.from(bytes), 0), { value: n, next: bytes.length });
	}
	assert.throws(() => vlq(0x10000000));
});

test('tempo meta: 120 BPM is 500000 microseconds a quarter', () => {
	assert.deepEqual(tempo(120), [0xff, 0x51, 0x03, 0x07, 0xa1, 0x20]);
	assert.deepEqual(trackName('ab'), [0xff, 0x03, 0x02, 0x61, 0x62]);
});

test('a format 1 file, byte for byte', () => {
	const bytes = writeSmf([
		{ events: [{ tick: 0, bytes: tempo(120) }] },
		{
			events: [
				// Given out of order: the writer sorts by tick, and a note off before a note on of the same tick.
				{ tick: 480, bytes: [0x90, 60, 100] },
				{ tick: 0, bytes: [0x90, 60, 100] },
				{ tick: 480, bytes: [0x80, 60, 0] },
				{ tick: 960, bytes: [0x80, 60, 0] },
			],
		},
	]);
	const expected = [
		...[0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 2, 0x01, 0xe0],
		...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 11],
		...[0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, 0x00, 0xff, 0x2f, 0x00],
		...[0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, 22],
		...[0x00, 0x90, 60, 100],
		...[0x83, 0x60, 0x80, 60, 0],
		...[0x00, 0x90, 60, 100],
		...[0x83, 0x60, 0x80, 60, 0],
		...[0x00, 0xff, 0x2f, 0x00],
	];
	assert.deepEqual([...bytes], expected);
	const read = readSmf(bytes);
	assert.equal(read.format, 1);
	assert.equal(read.ppq, 480);
	assert.equal(read.tracks.length, 2);
	assert.equal(must(read.tracks[1], 'tracks[1]').noteOns, 2);
	assert.deepEqual(
		must(read.tracks[1], 'tracks[1]').events.map((e) => [e.tick, ...e.bytes]),
		[
			[0, 0x90, 60, 100],
			[480, 0x80, 60, 0],
			[480, 0x90, 60, 100],
			[960, 0x80, 60, 0],
			[960, 0xff, 0x2f],
		],
	);
});

test('the reader takes running status and names', () => {
	const body = [0x00, 0xff, 0x03, 0x03, 0x62, 0x61, 0x73, 0x00, 0x91, 40, 90, 0x10, 41, 80, 0x10, 40, 0, 0x00, 0xff, 0x2f, 0x00];
	const file = Uint8Array.from([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, body.length, ...body]);
	const read = readSmf(file);
	assert.equal(read.format, 0);
	assert.equal(must(read.tracks[0], 'tracks[0]').name, 'bas');
	assert.equal(must(read.tracks[0], 'tracks[0]').noteOns, 2);
	assert.deepEqual(must(read.tracks[0], 'tracks[0]').events[3], { tick: 32, bytes: [0x91, 40, 0] });
	assert.throws(() => readSmf(Uint8Array.from([1, 2, 3, 4])));
});
