import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamEvents } from '../test/upstream.ts';
import { clipKinds, type ClipSource, readClipSource, type TextEdit } from './clip.ts';
import { degreeToMidi, melodyEdits, noteName, noteNumber, readMelody, readScale, type RollNote, writeMelody } from './pianoroll.ts';
import { cycleChance, type Drums, drumEdits, readDrums, ringOf, setEuclid, setSteps, toggleStep, writeDrums } from './steps.ts';
import { must } from './must.ts';

function apply(code: string, edits: TextEdit[]): string {
	return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

function source(code: string, chain = 0): ClipSource {
	const s = readClipSource(code, chain);
	assert.ok(s, `no clip in ${code}`);
	return s;
}

function melody(code: string, cycles = 1) {
	const m = readMelody(source(code), cycles);
	if ('error' in m) throw new Error(m.error);
	return m;
}

function drums(code: string): Drums {
	const d = readDrums(source(code));
	if ('error' in d) throw new Error(d.error);
	return d;
}

/** Drums are one-shots: what counts is where each hit starts. */
async function onsets(text: string): Promise<string[]> {
	return (await upstreamEvents(text)).map((e) => e.replace(/-[\d.]+:/, ':'));
}

/** Reads the line, writes it back unchanged, and returns the new string. */
function roundTrip(code: string, cycles = 1): string {
	const s = source(code);
	const m = readMelody(s, cycles);
	if ('error' in m) throw new Error(m.error);
	return writeMelody(m.notes, cycles, m.style, m.flats).notes;
}

test('tells melody parts from drum parts', () => {
	const code = [
		'$lead: note("c3 e3 g3").s("sawtooth")',
		'$deg: n("0 2 4").scale("C:minor")',
		'$drums: s("bd*4, ~ sd ~ sd")',
		'$kit: s("bd sd").bank("RolandTR909")',
		'$pad: chord("<C^7 Dm7>").voicing()',
		'$fx: s("sawtooth").lpf(400)',
		'$built: stack(note("c3"), s("hh*8"))',
		'$rand: note(irand(12).add(48))',
		'$piano: n("0 4 7").s("piano")',
	].join('\n');
	assert.deepEqual(clipKinds(code), ['melody', 'melody', 'drums', 'drums', 'melody', undefined, 'melody', 'melody', 'melody']);
});

test('finds the string and says why a part is read-only', () => {
	const lead = source('$lead: note("c3 e3").s("sawtooth").velocity("0.5 1")');
	assert.equal(lead.call, 'note');
	assert.equal(lead.literal?.text, 'c3 e3');
	assert.equal(lead.velocity?.kind, 'string');
	assert.equal(lead.reason, undefined);
	assert.match(source('$rand: note(irand(12).add(48))').reason ?? '', /irand/);
	assert.match(source('$built: stack(note("c3"), s("hh*8"))').reason ?? '', /built by code \(stack\)/);
	assert.match(source('$pad: chord("<C^7 Dm7>").voicing()').reason ?? '', /chord/);
	assert.equal(source('$kit: s("bd sd").bank("RolandTR909")').bank, 'RolandTR909');
	assert.deepEqual(source('$m: note("c3").fast(2).mask("<1 0>")').transforms, ['fast', 'mask']);
	assert.equal(source('$d: n("0 2").scale("C:minor")').scale, 'C:minor');
	assert.equal(source('$d: n("0 2").scale("<C:minor D:major>")').scalePattern, true);
});

test('note names and scales as upstream', () => {
	assert.equal(noteNumber('c3'), 48);
	assert.equal(noteNumber('c'), 48);
	assert.equal(noteNumber('eb4'), 63);
	assert.equal(noteNumber('c#-1'), 1);
	assert.equal(noteNumber('bd'), undefined);
	assert.equal(noteName(63, true), 'eb4');
	assert.equal(noteName(63), 'd#4');
	const minor = readScale('C:minor')!;
	assert.deepEqual([0, 2, 4, 7, -1].map((d) => degreeToMidi(d, minor)), [48, 51, 55, 60, 46]);
	assert.equal(readScale('D4:dorian')!.root, 62);
	assert.equal(readScale('C:minor:pentatonic')!.steps.length, 5);
	assert.equal(readScale('C:nonsense'), undefined);
});

const MELODIES: [string, string, number][] = [
	['$a: note("c3 e3 g3 b3")', 'c3 e3 g3 b3', 1],
	['$a: note("c3 ~ e3 g3")', 'c3 ~ e3 g3', 1],
	['$a: note("[c3,e3] g3")', '[c3,e3] g3', 1],
	['$a: note("c3@2 ~ e3")', 'c3@2 ~ e3', 1],
	['$a: note("c3 _ _ e3")', 'c3@3 e3', 1],
	['$a: note("c3 [e3 g3]")', 'c3@2 e3 g3', 1],
	['$a: note("<c3 e3>")', '<c3 e3>', 2],
	['$a: note("<[c3 e3] [g3 b3]>")', '<[c3 e3] [g3 b3]>', 2],
	['$a: note("c3 e3, g2")', 'c3 e3, g2', 1],
	['$a: note("eb3 bb3")', 'eb3 bb3', 1],
	['$a: note("60 64 67")', '60 64 67', 1],
	['$a: note("c3 e3").fast(2)', 'c3 e3', 1],
	['$a: n("0 2 4 <5 7>").scale("C:minor")', '<[0 2 4 5] [0 2 4 7]>', 2],
	['$a: note("c3 <e3 g3>")', '<[c3 e3] [c3 g3]>', 2],
	['$a: note("c3? e3?0.25")', 'c3? e3?0.25', 1],
];

test('reads and writes melodies back to the same music', async () => {
	for (const [code, expected, cycles] of MELODIES) {
		const written = roundTrip(code, cycles);
		assert.equal(written, expected, code);
		if (code.includes('?')) continue;
		const original = source(code).literal!.text;
		assert.deepEqual(await upstreamEvents(written, cycles * 2), await upstreamEvents(original, cycles * 2), code);
	}
});

test('a melody shown over more cycles than it lasts is written once', () => {
	assert.equal(roundTrip('$a: note("c3 e3")', 4), 'c3 e3');
	assert.equal(roundTrip('$a: note("<c3 e3>")', 4), '<c3 e3>');
});

test('degrees, numbers, the grid and the period', () => {
	const m = melody('$a: n("0 2 4").scale("C:minor")');
	assert.equal(m.style, 'degrees');
	assert.deepEqual(m.notes.map((n) => n.pitch), [0, 2, 4]);
	assert.equal(melody('$a: note("c3 e3 g3 b3")').grid, 4);
	assert.equal(melody('$a: note("c3 [e3 g3]")').grid, 4);
	assert.equal(melody('$a: note("c3*8")').grid, 8);
	assert.equal(melody('$a: note("<c3 e3 g3>")', 3).period, 3);
	assert.equal(melody('$a: note("60 64")').style, 'numbers');
	assert.ok('error' in readMelody(source('$a: note("c3 bd")'), 1));
	assert.ok('error' in readMelody(source('$a: note("c3 60")'), 1));
	assert.ok('error' in readMelody(source('$a: note("c3/2")'), 1));
	assert.ok('error' in readMelody(source('$a: note(irand(12))'), 1));
});

test('adds a note, moves one and holds one', async () => {
	const gap = '$lead: note("c3 ~ e3 g3").s("sawtooth")';
	const g = melody(gap);
	const filled = melodyEdits(gap, source(gap), [...g.notes, { start: 0.25, length: 0.25, pitch: 50, velocity: 1, chance: 1 }], 1, { style: g.style, flats: g.flats, velocity: false });
	assert.ok('edits' in filled);
	assert.equal(apply(gap, filled.edits), '$lead: note("c3 d3 e3 g3").s("sawtooth")');
	const code = '$lead: note("c3 e3 g3 b3").s("sawtooth")';
	const s = source(code);
	const m = melody(code);
	// An eighth on top of a held note is a second line.
	const added: RollNote[] = [...m.notes, { start: 0.625, length: 0.125, pitch: 50, velocity: 1, chance: 1 }];
	const result = melodyEdits(code, s, added, 1, { style: m.style, flats: m.flats, velocity: false });
	assert.ok('edits' in result);
	const after = apply(code, result.edits);
	assert.equal(after, '$lead: note("c3 e3 g3 b3, ~ ~ ~ ~ ~ d3 ~ ~").s("sawtooth")');
	assert.deepEqual(await upstreamEvents('c3 e3 g3 b3, ~ ~ ~ ~ ~ d3 ~ ~'), ['0-0.25:c3', '0.25-0.5:e3', '0.5-0.75:g3', '0.625-0.75:d3', '0.75-1:b3']);
	// Held over two steps, and a note in a second cycle.
	const held = m.notes.map((n, i) => (i === 0 ? { ...n, length: 0.5 } : n)).filter((_, i) => i !== 1);
	assert.equal(writeMelody(held, 1, 'names', false).notes, 'c3@2 g3 b3');
	const two = [...m.notes, { start: 1, length: 1, pitch: 55, velocity: 1, chance: 1 }];
	assert.equal(writeMelody(two, 2, 'names', false).notes, '<[c3 e3 g3 b3] g3>');
	// Overlapping lines become a stack.
	const over = [...m.notes, { start: 0, length: 1, pitch: 36, velocity: 1, chance: 1 }];
	assert.equal(writeMelody(over, 1, 'names', false).notes, 'c3 e3 g3 b3, c2');
});

test('a clip shown from another cycle writes its alternation turned', async () => {
	// Shown from cycle 1: the first shown cycle (e3) must play in song cycle 1.
	const shown: RollNote[] = [
		{ start: 0, length: 1, pitch: 52, velocity: 1, chance: 1 },
		{ start: 1, length: 1, pitch: 48, velocity: 1, chance: 1 },
	];
	const text = writeMelody(shown, 2, 'names', false, 1).notes;
	assert.equal(text, '<c3 e3>');
	assert.deepEqual(await upstreamEvents(text, 2), ['0-1:c3', '1-2:e3']);
});

test('velocities are written only when changed, one per onset', async () => {
	const code = '$lead: note("c3 e3 g3 b3").s("sawtooth")';
	const s = source(code);
	const m = melody(code);
	assert.deepEqual(m.notes.map((n) => n.velocity), [1, 1, 1, 1]);
	const soft = m.notes.map((n, i) => ({ ...n, velocity: i === 1 ? 0.5 : 1 }));
	const plain = melodyEdits(code, s, soft, 1, { style: 'names', flats: false, velocity: false });
	assert.ok('edits' in plain);
	assert.equal(apply(code, plain.edits), code);
	const written = melodyEdits(code, s, soft, 1, { style: 'names', flats: false, velocity: true });
	assert.ok('edits' in written);
	const after = apply(code, written.edits);
	assert.equal(after, '$lead: note("c3 e3 g3 b3").velocity("1 0.5 1 1").s("sawtooth")');
	// Read back.
	assert.deepEqual(melody(after).notes.map((n) => n.velocity), [1, 0.5, 1, 1]);
	// An existing string is replaced; one value for all is a number.
	const again = melodyEdits(after, source(after), m.notes.map((n) => ({ ...n, velocity: 0.8 })), 1, { style: 'names', flats: false, velocity: true });
	assert.ok('edits' in again);
	assert.equal(apply(after, again.edits), '$lead: note("c3 e3 g3 b3").velocity(0.8).s("sawtooth")');
	// Two lines: one velocity string at slot resolution, so no note plays twice.
	const { core, mini } = await import('../test/upstream.ts').then((u) => u.upstream());
	const both = writeMelody(
		[
			{ start: 0, length: 0.5, pitch: 48, velocity: 0.5, chance: 1 },
			{ start: 0.5, length: 0.5, pitch: 52, velocity: 1, chance: 1 },
			{ start: 0, length: 1, pitch: 36, velocity: 0.5, chance: 1 },
		],
		1,
		'names',
		false,
	);
	assert.deepEqual(both, { notes: 'c3 e3, c2', velocity: '0.5 1' });
	const haps = core.note(mini(both.notes)).velocity(mini(both.velocity)).queryArc(0, 1).filter((h: { hasOnset(): boolean }) => h.hasOnset());
	assert.equal(haps.length, 3);
	// A velocity set by code is not written.
	const slider = '$a: note("c3").velocity(slider(0.5))';
	const refused = melodyEdits(slider, source(slider), melody(slider).notes, 1, { style: 'names', flats: false, velocity: true });
	assert.ok('refused' in refused);
});

const DRUMS: [string, string][] = [
	['$d: s("bd*4, ~ sd ~ sd")', 'bd*4, ~ sd ~ sd'],
	['$d: s("bd*4, ~ sd ~ sd, [~ hh]*4")', 'bd*4, ~ sd ~ sd, [~ hh]*4'],
	['$d: s("bd sd hh")', 'bd sd hh'],
	['$d: s("bd(3,8,2)")', 'bd(3,8,2)'],
	['$d: s("bd(3,8), hh*8")', 'bd(3,8), hh*8'],
	['$d: sound("bd:3 ~ sd:1 ~")', 'bd:3 sd:1'],
	['$d: s("bd sd").bank("RolandTR909")', 'bd sd'],
	['$d: s("[bd sd]*2")', 'bd sd bd sd'],
	['$d: s("bd ~ ~ bd ~ ~ bd ~")', 'bd ~ ~ bd ~ ~ bd ~'],
	['$d: s("bd*3")', 'bd*3'],
];

test('a drum part with a sample in one clip keeps its editor', () => {
	const source = readClipSource('const X = { A: "bd*2", B: "<vox ~>" }\n$x: s("<A@4 B@4>".pickRestart(X))', 0, 'A');
	assert.deepEqual([source?.kind, source?.literal?.text], ['drums', 'bd*2']);
	assert.equal(readClipSource('const X = { A: "vox", B: "<pad ~>" }\n$x: s("<A@4 B@4>".pickRestart(X))', 0, 'A'), undefined);
});

test('a part with no sound in it yet is a drum part, with clips or without', () => {
	assert.equal(readClipSource('$drums: s("~")', 0)?.kind, 'drums');
	assert.equal(readClipSource('const X = { A: "~" }\n$x: s("<A@4>".pickRestart(X))', 0, 'A')?.kind, 'drums');
});

test('reads and writes drums back to the same music', async () => {
	for (const [code, expected] of DRUMS) {
		const written = writeDrums(drums(code));
		assert.equal(written, expected, code);
		assert.deepEqual(await onsets(written), await onsets(source(code).literal!.text), code);
	}
});

test('the step grid', () => {
	const d = drums('$d: s("bd*4, ~ sd ~ sd")');
	assert.equal(d.steps, 16);
	assert.deepEqual(
		d.rows.map((r) => r.sound),
		['bd', 'sd'],
	);
	assert.equal(drums('$d: s("bd*3")').steps, 12);
	assert.equal(drums('$d: s("hh*32")').steps, 32);
	assert.ok('error' in readDrums(source('$d: s("<bd sd>")')));
	assert.ok('error' in readDrums(source('$d: s("bd*5")')));
	assert.ok('error' in readDrums(source('$d: s("bd/2")')));
});

test('toggles a step, sets a ring and a chance', async () => {
	const code = '$drums: s("bd*4, ~ sd ~ sd")';
	const s = source(code);
	let d = drums(code);
	d = toggleStep(d, 0, 2);
	const toggled = drumEdits(code, s, d);
	assert.ok('edits' in toggled);
	assert.equal(apply(code, toggled.edits), '$drums: s("bd bd bd ~ bd ~ bd ~, ~ sd ~ sd")');
	const ring = setEuclid(drums(code), 0, 3, 8, 2);
	assert.equal(writeDrums(ring), 'bd(3,8,2), ~ sd ~ sd');
	assert.deepEqual(await onsets('bd(3,8,2)'), await onsets(must(ring.rows[0], 'rows[0]').hits.map((h) => (h ? 'bd' : '~')).join(' ')));
	assert.deepEqual(ringOf(ring, 0), { k: 3, n: 8, r: 2, euclid: true });
	// A hand edit after the ring leaves it.
	assert.equal(must(toggleStep(ring, 0, 1).rows[0], 'rows[0]').euclid, undefined);
	const chance = cycleChance(drums(code), 1, 4);
	assert.equal(writeDrums(chance), 'bd*4, ~ sd?0.25 ~ sd');
	assert.equal(writeDrums(cycleChance(cycleChance(drums(code), 1, 4), 1, 4)), 'bd*4, ~ sd? ~ sd');
	// Merged sequences stay merged until two sounds share a step.
	const merged = drums('$d: s("bd sd hh")');
	assert.equal(writeDrums(merged), 'bd sd hh');
	assert.equal(writeDrums(toggleStep(merged, 1, 0)), 'bd, sd sd ~, ~ ~ hh');
	// Fewer steps keep the hits on the new grid.
	assert.equal(writeDrums(setSteps(drums('$d: s("hh*16")'), 8)), 'hh*8');
	// All off writes a rest.
	assert.equal(writeDrums({ steps: 4, rows: [{ sound: 'bd', hits: [0, 0, 0, 0] }], merged: false }), '~');
});

test('a part in clip form opens one clip: the one asked for, else the first', () => {
	const code = 'const BASS = { A: "c2 eb2", B: "g2 f2" }\n$bass: note("<A@4 B@4>".pickRestart(BASS)).s("sawtooth")\n$d: s("<X@8>".pickRestart({ X: "bd*4, hh*8" }))\n';
	const first = readClipSource(code, 0);
	assert.equal(first?.kind, 'melody');
	assert.equal(first?.clip, 'A');
	assert.deepEqual(first?.clips, ['A', 'B']);
	assert.equal(first?.literal?.text, 'c2 eb2');
	assert.equal(first?.reason, undefined);
	const b = readClipSource(code, 0, 'B');
	assert.equal(b?.literal && code.slice(b.literal.from, b.literal.to), 'g2 f2');
	assert.equal(readClipSource(code, 1)?.kind, 'drums');
	assert.equal(readClipSource(code, 1)?.literal?.text, 'bd*4, hh*8');
});

test('a step grid is not written over a string that changes from cycle to cycle', () => {
	const open = drums('$drums: s("bd*4, ~ sd")');
	const later = '$drums: s("<bd*4 [bd sd]>")';
	assert.ok('refused' in drumEdits(later, source(later), toggleStep(open, 0, 1)));
});
