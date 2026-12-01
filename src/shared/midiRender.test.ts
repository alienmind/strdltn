import assert from 'node:assert/strict';
import test from 'node:test';
import { audibleParts, drumNote, hapToNote, midiFileName, noteEvents, partName, renderMidiFile } from './midiRender.ts';
import { readSmf } from './smf.ts';
import { must } from './must.ts';

test('haps with a pitch become notes on channel 1 or midichan', () => {
	assert.deepEqual(hapToNote({ begin: 0, end: 0.25, value: { note: 'c3', s: 'sawtooth' } }), { start: 0, end: 0.25, pitch: 48, velocity: 127, channel: 1 });
	assert.equal(hapToNote({ begin: 0, end: 1, value: { note: 61.6 } })?.pitch, 62);
	assert.equal(hapToNote({ begin: 0, end: 1, value: { freq: 440 } })?.pitch, 69);
	// `n` alone is a sample number, and superdough plays a synth from `note` or `freq` only.
	assert.equal(hapToNote({ begin: 0, end: 1, value: { n: 50, s: 'sine' } }), undefined);
	assert.equal(hapToNote({ begin: 0, end: 1, value: { note: 60, midichan: 3 } })?.channel, 3);
	assert.equal(hapToNote({ begin: 0, end: 1, value: 'e4' })?.pitch, 64);
	assert.equal(hapToNote({ begin: 0, end: 1, value: { s: 'sawtooth' } }), undefined);
});

test('velocity from velocity, else gain, 1 to 127', () => {
	assert.equal(hapToNote({ begin: 0, end: 1, value: { note: 60, velocity: 0.5 } })?.velocity, 64);
	assert.equal(hapToNote({ begin: 0, end: 1, value: { note: 60, gain: 0.25 } })?.velocity, 32);
	assert.equal(hapToNote({ begin: 0, end: 1, value: { note: 60, gain: 2 } })?.velocity, 127);
	assert.equal(hapToNote({ begin: 0, end: 1, value: { note: 60, velocity: 0.001 } })?.velocity, 1);
	assert.equal(hapToNote({ begin: 0, end: 0.5, value: { note: 60, clip: 0.5 } })?.end, 0.25);
});

test('drum sounds are General MIDI notes on channel 10', () => {
	const pairs: [string, number][] = [
		['bd', 36],
		['sd', 38],
		['cp', 39],
		['rim', 37],
		['hh', 42],
		['oh', 46],
		['lt', 45],
		['mt', 47],
		['ht', 50],
		['cr', 49],
		['rd', 51],
		['cb', 56],
		['tr909_bd', 36],
		['hh:3', 42],
		['misc', 76],
	];
	for (const [sound, note] of pairs) assert.equal(drumNote(sound), note, sound);
	assert.equal(drumNote('sawtooth'), undefined);
	assert.deepEqual(hapToNote({ begin: 0.5, end: 0.75, value: { s: 'sd', gain: 1 } }), { start: 0.5, end: 0.75, pitch: 38, velocity: 127, channel: 10 });
	assert.equal(hapToNote({ begin: 0, end: 1, value: 'bd' })?.channel, 10);
});

test('note events: ticks, overlaps of one pitch, the end of the render', () => {
	const events = noteEvents(
		[
			{ start: 0, end: 0.5, pitch: 60, velocity: 100, channel: 1 },
			// Starts before the first ends: the first is cut there.
			{ start: 0.25, end: 0.5, pitch: 60, velocity: 90, channel: 1 },
			// A twin on the same tick: dropped, the louder one stays.
			{ start: 0.25, end: 0.5, pitch: 60, velocity: 10, channel: 1 },
			// Runs past the end: stopped there.
			{ start: 1.5, end: 3, pitch: 64, velocity: 80, channel: 2 },
			// After the end: left out.
			{ start: 2, end: 2.5, pitch: 67, velocity: 80, channel: 1 },
		],
		2,
	);
	assert.deepEqual(
		events.map((e) => [e.tick, ...e.bytes]),
		[
			[0, 0x90, 60, 100],
			[480, 0x80, 60, 0],
			[480, 0x90, 60, 90],
			[960, 0x80, 60, 0],
			[2880, 0x91, 64, 80],
			[3840, 0x81, 64, 0],
		],
	);
});

test('a song renders to a tempo track and a track per part', () => {
	const file = renderMidiFile('zz', 0.5, 1, [
		{ label: '$lead', haps: [0, 0.25, 0.5, 0.75].map((b, i) => ({ begin: b, end: b + 0.25, value: { note: 48 + i * 4 } })) },
		{
			label: '_$drums',
			haps: [
				{ begin: 0, end: 0.25, value: { s: 'bd' } },
				{ begin: 0.5, end: 0.75, value: { s: 'sd' } },
				{ begin: 0.5, end: 0.75, value: { s: 'sawtooth' } },
			],
		},
	]);
	assert.deepEqual(file.tracks, [
		{ name: 'lead', notes: 4 },
		{ name: 'drums', notes: 2 },
	]);
	assert.equal(file.skipped, 1);
	const read = readSmf(file.bytes);
	assert.equal(read.format, 1);
	assert.equal(read.tracks.length, 3);
	assert.deepEqual(
		read.tracks.map((t) => [t.name, t.noteOns]),
		[
			['zz', 0],
			['lead', 4],
			['drums', 2],
		],
	);
	// 0.5 cps is 120 BPM: 500000 microseconds a quarter.
	assert.deepEqual(must(read.tracks[0], 'tracks[0]').events.find((e) => e.bytes[1] === 0x51)?.bytes, [0xff, 0x51, 0x07, 0xa1, 0x20]);
	assert.ok(must(read.tracks[2], 'tracks[2]').events.some((e) => e.bytes[0] === 0x99 && e.bytes[1] === 38));
});

test('names: parts, files, and which parts a song render takes', () => {
	assert.equal(partName('$bass'), 'bass');
	assert.equal(partName('_$bass'), 'bass');
	assert.equal(partName('$#0'), 'part 1');
	assert.equal(midiFileName('music/zz.strudel'), 'music/zz.mid');
	assert.equal(midiFileName('zz.strudel', 'lead synth'), 'zz.lead_synth.mid');
	assert.deepEqual(audibleParts(['$a', '_$b', '$c_']), ['$a']);
	assert.deepEqual(audibleParts(['$a', 'S$b', '_$c']), ['S$b']);
});
