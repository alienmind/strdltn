import assert from 'node:assert/strict';
import test from 'node:test';
import { readClipSource, type TextEdit } from './clip.ts';
import { followSongScaleEdits, readSongScale, scaleLabel, scaleParts, scaleValue, songScaleEdits, songScaleView, withSongScale } from './songScale.ts';

function apply(code: string, edits: TextEdit[]): string {
	return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

const SONG = '// my song\nsetcpm(120/4)\nconst SCALE = "g:phrygian"\n$lead: n("0 2").scale(SCALE)\n$pad: n("0").scale("g:phrygian")\n$bass: n("0").scale("G2:phrygian")\n$keys: note("c3")\n';

test('the song scale is the string of `const SCALE` at the start of a line', () => {
	assert.deepEqual(readSongScale(SONG), { value: 'g:phrygian', from: SONG.indexOf('g:phrygian'), to: SONG.indexOf('g:phrygian') + 10 });
	assert.equal(readSongScale('$a: n("0").scale("c:major")'), undefined);
	assert.equal(readSongScale('// const SCALE = "c:major"'), undefined);
});

test('setting the song scale replaces the constant, or writes it before the first line of code', () => {
	assert.equal(apply(SONG, songScaleEdits(SONG, 'a:minor').edits), SONG.replace('const SCALE = "g:phrygian"', 'const SCALE = "a:minor"'));
	const bare = '// title\n\n$a: note("c3")\n';
	assert.equal(apply(bare, songScaleEdits(bare, 'c:major').edits), '// title\n\nconst SCALE = "c:major"\n$a: note("c3")\n');
	const block = '/* a song\n   by me */\n$a: note("c3")\n';
	assert.equal(apply(block, songScaleEdits(block, 'c:major').edits), '/* a song\n   by me */\nconst SCALE = "c:major"\n$a: note("c3")\n');
});

test('follow: every literal scale becomes SCALE, or only the ones of one name; other octaves stay', () => {
	const all = followSongScaleEdits(SONG);
	assert.ok('edits' in all);
	assert.equal(apply(SONG, all.edits), SONG.replace('.scale("g:phrygian")', '.scale(SCALE)'));
	// The song scale changed after the parts were written: they still can follow.
	const moved = 'const SCALE = "a:minor"\n$a: n("0").scale("c:minor")\n$b: n("0").scale("C3:minor")\n$c: n("0").scale("d:dorian")\n$d: n("0").scale("c2:minor")\n';
	const some = followSongScaleEdits(moved, 'c:minor');
	assert.ok('edits' in some);
	assert.equal(apply(moved, some.edits), moved.replace('"c:minor"', 'SCALE').replace('"C3:minor"', 'SCALE'));
	const every = followSongScaleEdits(moved);
	assert.ok('edits' in every && every.edits.length === 3);
	assert.ok('refused' in followSongScaleEdits('$a: n("0").scale("g:phrygian")'));
	assert.ok('refused' in followSongScaleEdits('const SCALE = "c:major"\n$a: n("0").scale("<c:major a:minor>")'));
	assert.ok('refused' in followSongScaleEdits(moved, 'e:major'));
});

test('the view counts what follows the song scale and what has a scale of its own', () => {
	assert.deepEqual(songScaleView(SONG), { value: 'g:phrygian', following: 1, own: [{ name: 'g:phrygian', count: 1 }] });
	const mixed = 'const SCALE = "a:minor"\n$a: n("0").scale("c:minor")\n$b: n("0").scale("C3:minor")\n$c: n("0").scale("d:dorian")\n// $d: n("0").scale("d:dorian").scale(SCALE)\n';
	assert.deepEqual(songScaleView(mixed), { value: 'a:minor', following: 0, own: [{ name: 'c:minor', count: 2 }, { name: 'd:dorian', count: 1 }] });
	// Without the constant there is nothing to follow.
	assert.deepEqual(songScaleView('$a: n("0").scale("c:minor")'), { following: 0, own: [] });
});

test('a part with .scale(SCALE) reads the song scale', () => {
	const source = readClipSource(SONG, 0)!;
	assert.equal(source.scale, undefined);
	assert.equal(source.scaleCall?.arg, 'SCALE');
	const resolved = withSongScale(SONG, source);
	assert.equal(resolved.scale, 'g:phrygian');
	assert.equal(resolved.scalePattern, undefined);
	assert.equal(withSongScale('$a: n("0").scale(SCALE)', readClipSource('$a: n("0").scale(SCALE)', 0)!).scale, undefined);
});

test('a scale name as root and mode, and back', () => {
	assert.deepEqual(scaleParts('g:phrygian'), { root: 'g', mode: 'phrygian' });
	assert.deepEqual(scaleParts('C2:minor:pentatonic'), { root: 'c', mode: 'minor pentatonic' });
	assert.equal(scaleValue('f#', 'harmonic minor'), 'f#:harmonic:minor');
	assert.equal(scaleLabel('f#:harmonic:minor'), 'F# harmonic minor');
	assert.equal(scaleLabel('bb3:major'), 'Bb major');
});
