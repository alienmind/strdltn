import assert from 'node:assert/strict';
import test from 'node:test';
import { type ClipEditResult, type CopiedClip, clipGesture, copyClip, gestureProblem, singleEdit, soloClipCode, toClipForm } from './clipEdit.ts';

const SONG = `const BASS = { A: "c2 ~ c2 eb2", B: "g2 f2" }
$bass: note("<A@4 ~@4 B@4>".pickRestart(BASS)).s("sawtooth")
// @color red
$lead: note("c4 e4 g4").s("square")
$hats: s("hh*8")
`;

function code(result: ClipEditResult): string {
	if ('refused' in result) throw new Error(result.refused);
	return result.code;
}

function copied(text: string, chain: number, start: number, bars: number): CopiedClip {
	const clip = copyClip(text, chain, start, bars);
	if ('refused' in clip) throw new Error(clip.refused);
	return clip;
}

const selectorOf = (text: string, chain = 0) => [...text.matchAll(/"(<[^"]*>)"\.pickRestart/g)][chain]?.[1];

test('a plain part turns into clip form, above its comments, playing the same for the whole song', () => {
	const out = code(toClipForm(SONG, 1, 12));
	assert.match(out, /\nconst LEAD = \{ Lead: "c4 e4 g4" \}\n\/\/ @color red\n\$lead: note\("<Lead@12>"\.pickRestart\(LEAD\)\)\.s\("square"\)/);
});

test('a name the song uses already is not taken', () => {
	const out = code(toClipForm('const HATS = 1\n$hats: s("hh*8")\n', 0, 4));
	assert.match(out, /const HATS_CLIPS = \{ Hats: "hh\*8" \}/);
});

test('move, resize, delete and duplicate write the runs', () => {
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'move', start: 8, bars: 4, to: 4 }, 12))), '<A@4 B@4 ~@4>');
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'move', start: 8, bars: 4, to: 4, copy: true }, 12))), '<A@4 B@4 B@4>');
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'resize', start: 0, bars: 4, newStart: 0, newBars: 6 }, 12))), '<A@6 ~@2 B@4>');
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'delete', start: 0, bars: 4 }, 12))), '<~@8 B@4>');
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'duplicate', start: 0, bars: 4 }, 12))), '<A@4 A@4 B@4>');
});

test('a selector shorter than the song is written out to its end before the edit, so the other bars play the same', () => {
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'delete', start: 8, bars: 4 }, 16))), '<A@4 ~@8 A@4>');
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'delete', start: 12, bars: 4 }, 24))), '<A@4 ~@4 B@4 ~@8 B@4>');
	assert.equal(copied(SONG, 0, 12, 4).key, 'A');
});

test('a plain string of 3 bars in a song with no length gets a run where both start together again', () => {
	const song = '$bass: note("<c2 eb2 g2>").s("sawtooth")\n';
	assert.match(code(toClipForm(song, 0, 32)), /"<Bass@96>"\.pickRestart/);
	assert.match(code(toClipForm(`// @length 32\n${song}`, 0, 32)), /"<Bass@32>"\.pickRestart/);
	const pasted = code(clipGesture(song, 0, { op: 'paste', to: 4 }, 32, { text: 'c3', bars: 4 }));
	assert.equal(selectorOf(pasted), '<Bass@4 B@4 Bass@88>');
});

test('a part whose string is moved in time by a call after it is not put in clip form', () => {
	const result = toClipForm('$bass: note("c2 eb2").slow(2)\n', 0, 8);
	assert.match('refused' in result ? result.refused : '', /\.slow\(\) after the string/);
});

test('a double click on empty space draws a new empty clip', () => {
	const out = code(clipGesture(SONG, 0, { op: 'draw', start: 5, bars: 1 }, 12));
	assert.match(out, /const BASS = \{ A: "c2 ~ c2 eb2", B: "g2 f2", C: "~" \}/);
	assert.equal(selectorOf(out), '<A@4 ~ C ~@2 B@4>');
});

test('the first edit of a plain part converts it and edits it in one go', () => {
	const result = clipGesture(SONG, 1, { op: 'delete', start: 4, bars: 4 }, 12);
	const out = code(result);
	assert.match(out, /const LEAD = \{ Lead: "c4 e4 g4" \}/);
	assert.equal(selectorOf(out, 1), '<Lead@4 ~@4 Lead@4>');
});

test('paste into the same part reuses the clip; into another part of the same kind adds it', () => {
	assert.equal(selectorOf(code(clipGesture(SONG, 0, { op: 'paste', to: 4 }, 12, copied(SONG, 0, 8, 4)))), '<A@4 B@4 B@4>');
	const other = code(clipGesture(SONG, 1, { op: 'paste', to: 0 }, 12, copied(SONG, 0, 8, 4)));
	assert.match(other, /const LEAD = \{ Lead: "c4 e4 g4", B: "g2 f2" \}/);
	assert.equal(selectorOf(other, 1), '<B@4 Lead@8>');
});

test('a drum clip does not go into a melody part', () => {
	const result = clipGesture(SONG, 0, { op: 'paste', to: 0 }, 12, copied(SONG, 2, 0, 4));
	assert.ok('refused' in result);
});

test('a cut clip pastes from the clipboard, though its bars are empty now', () => {
	const clip = copied(SONG, 0, 0, 4);
	const cut = code(clipGesture(SONG, 0, { op: 'delete', start: 0, bars: 4 }, 12));
	assert.equal(selectorOf(cut), '<~@8 B@4>');
	assert.equal(selectorOf(code(clipGesture(cut, 0, { op: 'paste', to: 4 }, 12, clip))), '<~@4 A@4 B@4>');
	// Copied, then the original moved away: the paste is still the copied clip, not what sits at the old bars now.
	const moved = code(clipGesture(SONG, 0, { op: 'move', start: 0, bars: 4, to: 4 }, 12));
	assert.equal(selectorOf(code(clipGesture(moved, 0, { op: 'paste', to: 8 }, 12, clip))), '<~@4 A@4 A@4>');
	assert.ok('refused' in clipGesture(SONG, 0, { op: 'paste', to: 0 }, 12));
	assert.ok('refused' in copyClip(SONG, 0, 4, 4));
});

test('a gesture with bars that are not whole, or that do not fit in the song, is refused', () => {
	const refused = (gesture: Parameters<typeof clipGesture>[2], clip?: CopiedClip) => 'refused' in clipGesture(SONG, 0, gesture, 12, clip);
	assert.ok(refused({ op: 'delete', start: Number.NaN, bars: 4 }));
	assert.ok(refused({ op: 'paste', to: Number.NaN }, copied(SONG, 0, 0, 4)));
	assert.ok(refused({ op: 'move', start: 0, bars: 4, to: 9.5 }));
	assert.ok(refused({ op: 'move', start: 0, bars: 4, to: 12 }));
	assert.ok(refused({ op: 'move', start: 0, bars: 4, to: 10 }));
	assert.ok(refused({ op: 'move', start: 0, bars: 4, to: -2 }));
	assert.ok(refused({ op: 'draw', start: 0, bars: 8.5 }));
	assert.ok(refused({ op: 'duplicate', start: 8, bars: 4 }));
	assert.ok(refused({ op: 'resize', start: 0, bars: 4, newStart: 0, newBars: 0 }));
	assert.ok(refused({ op: 'delete', start: 0, bars: 4 }) === false);
	assert.equal(gestureProblem({ op: 'move', start: 0, bars: 4, to: 8 }, 12), undefined);
	assert.ok(gestureProblem({ op: 'draw', start: 0, bars: 1 }, 8.5));
});

test('add and rename a clip; the runs follow the new name', () => {
	assert.match(code(clipGesture(SONG, 0, { op: 'add' }, 12)), /B: "g2 f2", C: "~" \}/);
	const renamed = code(clipGesture(SONG, 0, { op: 'rename', key: 'B', to: 'Drop' }, 12));
	assert.match(renamed, /Drop: "g2 f2"/);
	assert.equal(selectorOf(renamed), '<A@4 ~@4 Drop@4>');
	assert.ok('refused' in clipGesture(SONG, 0, { op: 'rename', key: 'B', to: 'A' }, 12));
	assert.ok('refused' in clipGesture(SONG, 0, { op: 'rename', key: 'B', to: 'two words' }, 12));
});

test('a rename right after "a clip of its own" leaves no clip behind, also with the name from before', () => {
	const song = 'const KICK = { Kick: "bd*4" }\n$kick: s("<Kick@4 Kick@4>".pickRestart(KICK))';
	const own = code(clipGesture(song, 0, { op: 'own', start: 4, bars: 4 }, 8));
	const renamed = code(clipGesture(own, 0, { op: 'rename', key: 'Kick', to: 'Four', start: 4, bars: 4 }, 8));
	assert.match(renamed, /const KICK = \{ Kick: "bd\*4", Four: "bd\*4" \}/);
	assert.equal(selectorOf(renamed), '<Kick@4 Four@4>');
});

test('a rename of a clip that two parts share renames it in both selectors', () => {
	const song = 'const BASS = { A: "c2", B: "g2" }\n$bass: note("<A@4 B@4>".pickRestart(BASS))\n$sub: note("<B@4 A@4>".pickRestart(BASS)).s("sine")\n';
	const renamed = code(clipGesture(song, 0, { op: 'rename', key: 'B', to: 'Drop' }, 8));
	assert.match(renamed, /const BASS = \{ A: "c2", Drop: "g2" \}/);
	assert.equal(selectorOf(renamed, 0), '<A@4 Drop@4>');
	assert.equal(selectorOf(renamed, 1), '<Drop@4 A@4>');
});

test('a new entry in an object over several lines goes on its own line', () => {
	const song = 'const D = {\n  A: "bd*4",\n  B: "bd sd",\n}\n$d: s("<A@2 B@2>".pickRestart(D))\n';
	assert.match(code(clipGesture(song, 0, { op: 'add' }, 4)), /B: "bd sd",\n {2}C: "~",\n\}/);
});

test('one edit covers a whole gesture', () => {
	const after = code(clipGesture(SONG, 1, { op: 'delete', start: 4, bars: 4 }, 12));
	const edit = singleEdit(SONG, after);
	assert.equal(SONG.slice(0, edit.from) + edit.insert + SONG.slice(edit.to), after);
});

test('the solo code of a clip keeps the declarations and plays the clip for long', () => {
	const solo = soloClipCode(SONG, 0, 'B');
	assert.equal(solo, 'const BASS = { A: "c2 ~ c2 eb2", B: "g2 f2" }\nnote("<B@1024>".pickRestart(BASS)).s("sawtooth")\n');
	assert.equal(soloClipCode(SONG, 0, 'Z'), undefined);
});

test('a cut sample gets its clips in the order of the slices', () => {
	const out = code(toClipForm('$breaks: s("breaks165").slice(16, "0 3 [2 2]").gain(.2)\n', 0, 8));
	assert.equal(out, 'const BREAKS = { Breaks: "0 3 [2 2]" }\n$breaks: s("breaks165").slice(16, "<Breaks@8>".pickRestart(BREAKS)).gain(.2)\n');
});

test('a list of clips too long for one line gets a line for each', () => {
	const long = '0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15';
	const song = `const B = { A: "${long}" }\n$b: n("<A@8>".pickRestart(B))\n`;
	const once = code(clipGesture(song, 0, { op: 'own', start: 4, bars: 4 }, 8));
	assert.equal(once.split('$b')[0], `const B = {\n  A: "${long}",\n  A2: "${long}"\n}\n`);
	const twice = code(clipGesture(once, 0, { op: 'own', start: 0, bars: 2 }, 8));
	assert.equal(twice.split('$b')[0], `const B = {\n  A: "${long}",\n  A2: "${long}",\n  A3: "${long}"\n}\n`);
});

test('a clip of several places becomes a clip of its own in one', () => {
	const song = 'const B = { Main: "0 1", Main2: "5" }\n$b: s("breaks165").slice(8, "<Main@4 Main@4 ~@4>".pickRestart(B))\n';
	const out = clipGesture(song, 0, { op: 'own', start: 4, bars: 4 }, 12);
	assert.equal(code(out), 'const B = { Main: "0 1", Main2: "5", Main3: "0 1" }\n$b: s("breaks165").slice(8, "<Main@4 Main3@4 ~@4>".pickRestart(B))\n');
	assert.equal('key' in out && out.key, 'Main3');
	assert.ok('refused' in clipGesture(code(out), 0, { op: 'own', start: 4, bars: 4 }, 12));
	assert.ok('refused' in clipGesture(song, 0, { op: 'own', start: 8, bars: 4 }, 12));
	// One run over two scenes is cut where the scene is.
	assert.equal(selectorOf(code(clipGesture('const B = { A: "0" }\n$b: n("<A@8>".pickRestart(B))\n', 0, { op: 'own', start: 4, bars: 4 }, 8))), '<A@4 A2@4>');
});

test('a clip of strings with calls is copied, made its own and cleared like one string', () => {
	const beat = 'const KICK = { A: stack("bd*4", "hh*8".rev()) }\n$kick: s("<A@4 ~@4>".pickRestart(KICK))\n';
	const clip = copyClip(beat, 0, 0, 4);
	assert.ok(!('refused' in clip));
	const pasted = clipGesture(beat, 0, { op: 'paste', to: 4 }, 8, clip);
	assert.ok('code' in pasted);
	assert.match(pasted.code, /"<A@4 A@4>"/);
	const own = clipGesture(pasted.code, 0, { op: 'own', start: 4, bars: 4 }, 8);
	assert.ok('code' in own);
	assert.match(own.code, /\{ A: stack\("bd\*4", "hh\*8"\.rev\(\)\), A2: stack\("bd\*4", "hh\*8"\.rev\(\)\) \}/);
	const cleared = clipGesture(own.code, 0, { op: 'clear', key: 'A', start: 0, bars: 4 }, 8);
	assert.ok('code' in cleared);
	assert.match(cleared.code, /const KICK = \{ A2: stack\("bd\*4", "hh\*8"\.rev\(\)\) \}/);
});

test('a new name at some bars is for those bars only', () => {
	const song = '// @length 12\n$kick: s("bd*4")\n';
	const first = clipGesture(song, 0, { op: 'rename', key: 'Kick', to: 'Four', start: 4, bars: 4 }, 12);
	assert.equal(code(first), 'const KICK = { Kick: "bd*4", Four: "bd*4" }\n// @length 12\n$kick: s("<Kick@4 Four@4 Kick@4>".pickRestart(KICK))\n');
	// The next cells with the same name share the clip, and the old one goes with its last bar.
	const all = [0, 8].reduce((text, start) => code(clipGesture(text, 0, { op: 'rename', key: 'Kick', to: 'Four', start, bars: 4 }, 12)), code(first));
	assert.equal(all, 'const KICK = { Four: "bd*4" }\n// @length 12\n$kick: s("<Four@4 Four@4 Four@4>".pickRestart(KICK))\n');
	// A name that another clip has is refused.
	assert.ok('refused' in clipGesture(SONG, 0, { op: 'rename', key: 'A', to: 'B', start: 0, bars: 4 }, 12));
	// The only bars of a clip: its entry gets the name.
	assert.match(code(clipGesture(SONG, 0, { op: 'rename', key: 'B', to: 'Drop', start: 8, bars: 4 }, 12)), /\{ A: "c2 ~ c2 eb2", Drop: "g2 f2" \}/);
});
