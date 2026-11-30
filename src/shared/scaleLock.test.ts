import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { pitchOf } from './arrangement.ts';
import { readClipSource, type TextEdit } from './clip.ts';
import { degreeToken, readDegree, readMelody, readScale, writeMelody } from './pianoroll.ts';
import { degreeWordOf, mapNoteWords, midiOfDegreeWord, scaleFlats, scaleLockEdits, scaleUnlockEdits } from './scaleLock.ts';
import { withSongScale } from './songScale.ts';

function apply(code: string, edits: TextEdit[]): string {
	return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

function source(code: string) {
	const s = readClipSource(code, 0);
	assert.ok(s, `no clip in ${code}`);
	return withSongScale(code, s);
}

function lock(code: string, name: string, follow = false): string {
	const result = scaleLockEdits(code, source(code), { name, follow });
	if ('refused' in result) throw new Error(result.refused);
	return apply(code, result.edits);
}

function unlock(code: string): string {
	const result = scaleUnlockEdits(code, source(code));
	if ('refused' in result) throw new Error(result.refused);
	return apply(code, result.edits);
}

const phrygian = readScale('g:phrygian')!;

test('degree words: read, written, and as the MIDI note they play', () => {
	assert.deepEqual(readDegree('2'), { degree: 2, accidental: 0 });
	assert.deepEqual(readDegree('-1#'), { degree: -1, accidental: 1 });
	assert.deepEqual(readDegree('3bb'), { degree: 3, accidental: -2 });
	assert.equal(readDegree('c3'), undefined);
	assert.equal(degreeToken(2, 1), '2#');
	assert.equal(degreeToken(-1, 0), '-1');
	// G phrygian from g3 (55): g ab bb c d eb f.
	assert.equal(degreeWordOf(55, phrygian), '0');
	assert.equal(degreeWordOf(58, phrygian), '2');
	assert.equal(degreeWordOf(53, phrygian), '-1');
	// b3 is not in the scale: the degree below, a semitone up.
	assert.equal(degreeWordOf(59, phrygian), '2#');
	assert.equal(midiOfDegreeWord('2#', phrygian), 59);
	assert.equal(midiOfDegreeWord('7', phrygian), 67);
	assert.equal(midiOfDegreeWord('x', phrygian), undefined);
});

test('the note words of a string are mapped; weights, counts and Euclid arguments are not', () => {
	const upper = (w: string) => w.toUpperCase();
	assert.deepEqual(mapNoteWords('<c3 [e3 g3]>@2 ~ a3!2 b3*2 c4(3,8,2) d3?0.3', upper), { text: '<C3 [E3 G3]>@2 ~ A3!2 B3*2 C4(3,8,2) D3?0.3' });
	assert.deepEqual(mapNoteWords('0 -1 [2, 4]', (w) => `${w}x`), { text: '0x -1x [2x, 4x]' });
	assert.deepEqual(mapNoteWords('c3 bd', (w) => (w === 'bd' ? undefined : w)), { bad: 'bd' });
});

test('a scale with a minor third is spelled with flats', () => {
	assert.equal(scaleFlats(readScale('c:minor')!, 'c:minor'), true);
	assert.equal(scaleFlats(readScale('c:major')!, 'c:major'), false);
	assert.equal(scaleFlats(readScale('bb:major')!, 'bb:major'), true);
});

test('lock: note names become degrees of the scale, with everything else of the string kept', () => {
	assert.equal(lock('$lead: note("<g3 bb3> [c4 ab3]@2 f3?").s("saw")', 'g:phrygian'), '$lead: n("<0 2> [3 1]@2 -1?").scale("g:phrygian").s("saw")');
	assert.equal(lock('$lead: note("g3 b3").s("saw")', 'g:phrygian'), '$lead: n("0 2#").scale("g:phrygian").s("saw")');
	assert.equal(lock('const SCALE = "g:phrygian"\n$lead: note("g3 c4")', 'g:phrygian', true), 'const SCALE = "g:phrygian"\n$lead: n("0 3").scale(SCALE)');
	// A part that quantizes notes to a scale already: the call is replaced, not doubled.
	assert.equal(lock('$a: note("c3 d3")\n  .scale("c:major").s("tri")', 'c:minor'), '$a: n("0 1")\n  .scale("c:minor").s("tri")');
	// MIDI numbers too.
	assert.equal(lock('$a: note("60 62")', 'c4:major'), '$a: n("0 1").scale("c4:major")');
});

test('lock refuses what it cannot write', () => {
	const refused = (code: string, name = 'c:major') => {
		const result = scaleLockEdits(code, source(code), { name, follow: false });
		return 'refused' in result ? result.refused : '';
	};
	assert.match(refused('$a: n("0 2").scale("c:major")'), /already/);
	assert.match(refused('$a: note("c3 e3")', 'c:nonsense'), /not a scale/);
	assert.match(refused('$a: note("~"/*off "c3 e3"*/)'), /off/);
});

test('unlock: degrees become note names, spelled as the scale is, and the scale call goes', () => {
	assert.equal(unlock('$lead: n("<0 2> [3 1]@2 -1? 2#").scale("g:phrygian").s("saw")'), '$lead: note("<g3 bb3> [c4 ab3]@2 f3? b3").s("saw")');
	assert.equal(unlock('$a: n("0 2 4")\n  .scale("c:major")\n  .s("tri")'), '$a: note("c3 e3 g3")\n  .s("tri")');
	assert.equal(unlock('const SCALE = "a:minor"\n$a: n("0 2").scale(SCALE)'), 'const SCALE = "a:minor"\n$a: note("a3 c4")');
});

test('unlock refuses a scale it cannot name and a transform that needs the scale', () => {
	const refused = (code: string) => {
		const result = scaleUnlockEdits(code, source(code));
		return 'refused' in result ? result.refused : '';
	};
	assert.match(refused('$a: n("0 2").scale("c:<major minor>")'), /scale/);
	assert.match(refused('$a: n("0 2").scale("c:major").scaleTranspose(1)'), /scaleTranspose/);
	assert.match(refused('$a: note("c3")'), /not written in degrees/);
});

test('lock and unlock round trip, and the roll reads and writes a degree outside the scale', () => {
	const original = '$a: note("<[g3 b3] eb4> f3@3 ~").s("saw")';
	assert.equal(unlock(lock(original, 'g:phrygian')), original);
	const locked = lock(original, 'g:phrygian');
	const s = source(locked);
	const melody = readMelody(s, 2);
	if ('error' in melody) throw new Error(melody.error);
	assert.equal(melody.style, 'degrees');
	assert.deepEqual(
		melody.notes.filter((n) => n.accidental).map((n) => [n.pitch, n.accidental]),
		[[2, 1]],
	);
	// The writer may choose another form of the string; what it plays is the same, sharp included.
	const written = writeMelody(melody.notes, 2, 'degrees', false).notes;
	assert.match(written, /2#/);
	const again = readMelody(source(`$a: n("${written}").scale("g:phrygian")`), 2);
	assert.deepEqual('error' in again ? again : again.notes, melody.notes);
});

/** The notes a song's first part plays in two cycles, as `begin:midi`, sorted. */
async function played(code: string): Promise<string[]> {
	const song = await upstreamSong(code, 2);
	assert.equal(song.error, undefined, code);
	return (song.parts[0]?.haps ?? []).map((h) => `${h.begin}:${pitchOf(h.value)}`).sort();
}

test('upstream plays the locked part as the note names, also through the song scale constant', async () => {
	const original = '$a: note("<g3 [b3 c4]> [c4, eb4] f3")';
	assert.deepEqual(await played(lock(original, 'g:phrygian')), await played(original));
	const song = `const SCALE = "g:phrygian"\n${original}`;
	assert.deepEqual(await played(lock(song, 'g:phrygian', true)), await played(original));
});
