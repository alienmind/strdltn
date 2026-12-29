import assert from 'node:assert/strict';
import test from 'node:test';
import { type ClipSource, readClipSource, type TextEdit } from './clip.ts';
import { drawnVelocity, melodyEdits, readMelody } from './pianoroll.ts';

function apply(code: string, edits: TextEdit[]): string {
	return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

function source(code: string): ClipSource {
	const s = readClipSource(code, 0);
	assert.ok(s, `no clip in ${code}`);
	return s;
}

const EIGHT = '$a: note("<c3 d3 e3 f3 g3 a3 b3 c4>")';

function edit(code: string, cycles: number, from: number, change: (pitch: number) => number): string {
	const s = source(code);
	const m = readMelody(s, cycles, from);
	if ('error' in m) throw new Error(m.error);
	const notes = m.notes.map((n) => ({ ...n, pitch: change(n.pitch) }));
	const result = melodyEdits(code, s, notes, cycles, { style: m.style, flats: m.flats, velocity: false, from });
	if ('refused' in result) throw new Error(result.refused);
	return apply(code, result.edits);
}

test('an edit with fewer bars shown than the clip has keeps the bars not shown', () => {
	// c3 (48) one semitone up in the first bar; the 4-bar view must not cut the clip to 4 bars.
	assert.equal(
		edit(EIGHT, 4, 0, (p) => (p === 48 ? 49 : p)),
		'$a: note("<c#3 d3 e3 f3 g3 a3 b3 c4>")',
	);
});

test('a view of later bars writes them in their own place of the loop', () => {
	assert.equal(
		edit(EIGHT, 2, 6, (p) => p + 12),
		'$a: note("<c3 d3 e3 f3 g3 a3 b4 c5>")',
	);
	// From bar 7 the view runs over the loop's end into its first bar.
	assert.equal(
		edit(EIGHT, 2, 7, (p) => p + 12),
		'$a: note("<c4 d3 e3 f3 g3 a3 b3 c5>")',
	);
});

test('a view as long as the clip writes as before', () => {
	assert.equal(edit('$a: note("<c3 d3>")', 2, 0, (p) => p), '$a: note("<c3 d3>")');
});

test('a note drawn over another takes its velocity, so the string of the clip keeps its values', () => {
	const notes = [1, 0.37, 1].map((velocity, i) => ({ start: i / 4, velocity }));
	assert.equal(drawnVelocity(notes, 0.25), 0.37);
	assert.equal(drawnVelocity(notes, 0.75), 1);
	assert.equal(drawnVelocity([{ start: 0, velocity: 0.6 }], 0.5), 0.6);
	assert.equal(drawnVelocity([], 0), 1);
});
