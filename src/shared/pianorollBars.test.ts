// P5 and P6 of the manual checklist: the piano roll's writer over two bars and with a chance on a note, checked
// against what upstream plays.
import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamEvents } from '../test/upstream.ts';
import { readClipSource } from './clip.ts';
import { noteName, readMelody, readScale, type RollNote, SCALE_MODES, writeMelody } from './pianoroll.ts';
import { CHANCES } from './steps.ts';
import { must } from './must.ts';

const note = (start: number, pitch: number, chance = 1): RollNote => ({ start, length: 0.25, pitch, velocity: 1, chance });
const BAR_ONE = [note(0, 48), note(0.25, 52), note(0.5, 55), note(0.75, 59)];

test('P5: a note added in bar 2 of a 2-bar clip writes <[...] [...]>', () => {
	const written = writeMelody([...BAR_ONE, note(1, 60)], 2, 'names', false).notes;
	assert.equal(written, '<[c3 e3 g3 b3] [c4 ~ ~ ~]>');
});

test('P5: bar 2 plays every other cycle on upstream', async () => {
	const written = writeMelody([...BAR_ONE, note(1, 60)], 2, 'names', false).notes;
	const events = await upstreamEvents(written, 4);
	const c4 = events.filter((e) => e.endsWith(':c4')).map((e) => e.split('-')[0]);
	assert.deepEqual(c4, ['1', '3']);
	assert.equal(events.filter((e) => e.endsWith(':c3')).length, 2);
});

test('P5: the same notes in both bars are written once, as one bar', () => {
	const both = [...BAR_ONE, ...BAR_ONE.map((n) => ({ ...n, start: n.start + 1 }))];
	assert.equal(writeMelody(both, 2, 'names', false).notes, 'c3 e3 g3 b3');
});

test('P6: the chance of a note is written ?0.25, ? and ?0.75 as the roll cycles it 0.75, 0.5, 0.25', () => {
	// The roll's right-click goes 1 -> 0.75 -> 0.5 -> 0.25 -> 1 (src/clip/roll.ts, the same list as CHANCES of the steps).
	assert.deepEqual(CHANCES, [1, 0.75, 0.5, 0.25]);
	const written = CHANCES.map((chance) => writeMelody([note(0, 48, chance), note(0.5, 55)], 1, 'names', false).notes);
	assert.deepEqual(written, ['c3 ~ g3 ~', 'c3?0.25 ~ g3 ~', 'c3? ~ g3 ~', 'c3?0.75 ~ g3 ~']);
});

test('P6: the written chance reads back as the same chance', () => {
	for (const chance of CHANCES.slice(1)) {
		const text = writeMelody([note(0, 48, chance)], 1, 'names', false).notes;
		const source = readClipSource(`$lead: note("${text}")`, 0);
		assert.ok(source);
		const melody = readMelody(source, 1);
		assert.ok(!('error' in melody), text);
		assert.equal(must(melody.notes[0], 'notes[0]').chance, chance, text);
	}
});

test('P6: upstream plays a note with ?0.25 in about three cycles of four', async () => {
	const events = await upstreamEvents('c3?0.25 g3', 200);
	const c3 = events.filter((e) => e.endsWith(':c3')).length;
	assert.ok(c3 > 120 && c3 < 180, `c3 played ${c3} times of 200`);
});

test('a note a quarter of a step off the sixteenths: the rests are counted, and it reads and plays as written', async () => {
	const step = 1 / 16;
	const notes = [0, 3.75, 8, 12].map((at, i): RollNote => ({ start: at * step, length: step, pitch: 36, velocity: i ? 1 : 0.5, chance: 1 }));
	const { notes: text, velocity } = writeMelody(notes, 1, 'names', false);
	assert.equal(text, 'c2@4 ~@11 c2@4 ~@13 c2@4 ~@12 c2@4 ~@12');
	assert.equal(velocity, '0.5 ~@14 1 ~@16 1 ~@15 1 ~@15');
	const read = readMelody(must(readClipSource(`$a: note("${text}").velocity("${velocity}")`, 0), 'the part'), 1);
	assert.ok(!('error' in read));
	assert.deepEqual(read.notes.map(({ start, velocity: force }) => [start / step, force]), [[0, 0.5], [3.75, 1], [8, 1], [12, 1]]);
	const played = (await upstreamEvents(text)).map((event) => parseFloat(event) / step);
	assert.deepEqual(played.sort((a, b) => a - b), [0, 3.75, 8, 12]);
});

test('every scale of the menus is known by its name with colons, as the song has it', () => {
	for (const mode of SCALE_MODES) assert.ok(readScale(`g:${mode.replaceAll(' ', ':')}`), mode);
	assert.deepEqual(readScale('g:phrygian:dominant')?.steps.map((step) => noteName((7 + step) % 12, true).replace(/-?\d+$/, '')), ['g', 'ab', 'b', 'c', 'd', 'eb', 'f']);
});
