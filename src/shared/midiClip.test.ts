import assert from 'node:assert/strict';
import test from 'node:test';
import { clipFile, clipFileName, clipNotes, clipText, midiInstruments } from './midiClip.ts';
import type { RenderHap } from './midiRender.ts';

const hap = (begin: number, end: number, value: Record<string, unknown>): RenderHap => ({ begin, end, value });
const one = <T>(list: T[]): T => {
	assert.equal(list.length, 1);
	return list[0] as T;
};

test('a clip keeps the notes that start in its bars, from its own first bar', () => {
	const notes = clipNotes([hap(3, 4, { note: 'c3' }), hap(4, 5, { note: 'e3' }), hap(5.5, 7, { note: 'g3' }), hap(6, 7, { note: 'b3' })], 4, 2);
	assert.deepEqual(notes.map((n) => [n.pitch, n.start, n.end]), [[52, 0, 1], [55, 1.5, 2]]);
});

test('a quiet gain is no quiet velocity, a velocity of the part stays', () => {
	assert.deepEqual(clipNotes([hap(0, 1, { note: 60, gain: 0.1 }), hap(0, 1, { note: 62, gain: 0.05 })], 0, 1).map((n) => n.velocity), [100, 46]);
	assert.deepEqual(clipNotes([hap(0, 1, { note: 60, gain: 0.1, velocity: 0.5 })], 0, 1).map((n) => n.velocity), [64]);
});

test('chords go to a file and come back as the same chords', () => {
	const chord = (bar: number, names: string[]) => names.map((note) => hap(38 + bar, 39 + bar, { note, gain: 0.104 }));
	const notes = clipNotes([...chord(0, ['c#5', 'e5', 'g#4']), ...chord(1, ['b4', 'd#5', 'g#4'])], 38, 2);
	const pad = one(midiInstruments(clipFile('pad', 113 / 240, 2, notes)));
	assert.deepEqual([pad.name, pad.kind, pad.from, pad.bars], ['pad', 'melody', 0, 2]);
	assert.equal(clipText(pad, 0, 2), '<[[g#4,c#5,e5]] [[g#4,b4,d#5]]>');
});

test('a melody keeps its rests and lengths, triplets too', () => {
	const back = (haps: RenderHap[]) => {
		const track = one(midiInstruments(clipFile('x', 0.5, 1, clipNotes(haps, 0, 1))));
		return clipText(track, 0, 1);
	};
	assert.equal(back([hap(0, 0.25, { note: 'c3' }), hap(0.5, 1, { note: 'e3' })]), 'c3 ~ e3@2');
	assert.equal(back([hap(0, 1 / 3, { note: 'c3' }), hap(1 / 3, 2 / 3, { note: 'd3' }), hap(2 / 3, 1, { note: 'e3' })]), 'c3 d3 e3');
});

test('drums come back as drum words', () => {
	const beat = [0, 0.25, 0.5, 0.75].map((at) => hap(at, at + 0.25, { s: 'bd' })).concat([0.25, 0.75].map((at) => hap(at, at + 0.25, { s: 'sd' })));
	const drums = one(midiInstruments(clipFile('drums', 0.5, 1, clipNotes(beat, 0, 1))));
	assert.equal(drums.kind, 'drums');
	assert.equal(clipText(drums, 0, 1), 'bd*4, ~ sd ~ sd');
});

test('an instrument that comes in late says its first bar', () => {
	const late = one(midiInstruments(clipFile('late', 0.5, 8, clipNotes([hap(5, 6, { note: 'c3' })], 0, 8))));
	assert.deepEqual([late.from, late.bars], [5, 1]);
	assert.equal(clipText(late, late.from, late.bars), 'c3');
});

test('file names say the part and the bar, and hold no path', () => {
	assert.equal(clipFileName('unbroken.strudel', '$pad', 38), 'unbroken.pad.bar39.mid');
	assert.equal(clipFileName('a/b c.strudel', '$#0', 0), 'a_b_c.part_1.bar1.mid');
});

test('a file that is no MIDI file is refused', () => {
	assert.throws(() => midiInstruments(new Uint8Array([1, 2, 3, 4])), /MThd/);
});
