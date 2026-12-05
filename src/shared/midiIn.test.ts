import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from './chains.ts';
import { readClipSource } from './clip.ts';
import { clipGesture } from './clipEdit.ts';
import { generatorToggleEdits, liveChains, liveEdits, MIDIIN_SNIPPET, midiInEdits, midiInTranspiled, readMidiIn, transpileWithMidiIn } from './midiIn.ts';
import { litCode, offSelectors, partForm } from './partClips.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of result.edits) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const song = '// my song\nsetcps(0.5)\n$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(800)\n$drums: s("bd*4, hh*8")\n';

test('the LED of the generator keeps the notes in a comment and puts them back', () => {
	const off = apply(song, generatorToggleEdits(song, 0));
	assert.match(off, /\$lead: note\("~"\/\*off "c3 e3 g3 b3"\*\/\)\.s\("sawtooth"\)/);
	// The editors read the kept notes.
	const source = readClipSource(off, 0);
	assert.equal(source?.literal?.text, 'c3 e3 g3 b3');
	assert.ok(source?.off);
	assert.equal(off.slice(source!.literal!.from, source!.literal!.to), 'c3 e3 g3 b3');
	assert.equal(apply(off, generatorToggleEdits(off, 0)), song);
	// A drum part the same.
	const drums = apply(song, generatorToggleEdits(song, 1));
	assert.match(drums, /\$drums: s\("~"\/\*off "bd\*4, hh\*8"\*\/\)/);
	assert.equal(readClipSource(drums, 1)?.kind, 'drums');
});

test('an input turns the notes off and writes the register line once; none turns them on again', () => {
	const on = apply(song, midiInEdits(song, 0, 'Keystation 49'));
	assert.ok(on.startsWith(`// my song\n${MIDIIN_SNIPPET}setcps(0.5)\n`), on);
	assert.match(on, /\$lead: note\("~"\/\*off "c3 e3 g3 b3"\*\/\)\.s\("sawtooth"\)\.lpf\(800\)\.midiin\('Keystation 49'\)\n/);
	assert.equal(readMidiIn(on, 0), 'Keystation 49');
	// Another input: the port changes, nothing else.
	const other = apply(on, midiInEdits(on, 0, "Bob's keys"));
	assert.match(other, /\.midiin\('Bob\\'s keys'\)/);
	assert.equal(other.match(/register\('midiin'/g)?.length, 1);
	// A second part gets no second register line.
	const two = apply(other, midiInEdits(other, 1, 'Pads'));
	assert.equal(two.match(/register\('midiin'/g)?.length, 1);
	assert.match(two, /\$drums: s\("~"\/\*off "bd\*4, hh\*8"\*\/\)\.midiin\('Pads'\)/);
	// Off: the call goes and the notes come back. The register line stays.
	const back = apply(two, midiInEdits(two, 0, undefined));
	assert.match(back, /\$lead: note\("c3 e3 g3 b3"\)\.s\("sawtooth"\)\.lpf\(800\)\n/);
	assert.equal(readMidiIn(back, 0), undefined);
});

test('notes turned back on by hand stay on when an input is chosen again', () => {
	const on = apply(song, midiInEdits(song, 0, 'K'));
	const playing = apply(on, generatorToggleEdits(on, 0));
	assert.match(playing, /note\("c3 e3 g3 b3"\).*\.midiin\('K'\)/);
	assert.match(apply(playing, midiInEdits(playing, 0, 'K2')), /note\("c3 e3 g3 b3"\).*\.midiin\('K2'\)/);
});

test('the engine plays the input in place of the part own notes, found by the offset of their string', () => {
	const code = '$lead: note("~"/*off "c3 e3"*/).s("saw").midiin(\'K\')\n$drums: s("bd*4, sd").midiin(\'P\')\n$hats: s("hh*8")\n';
	const lead = code.indexOf('"~"');
	const drums = code.indexOf('"bd*4, sd"');
	const hats = code.indexOf('"hh*8"');
	const output = `note(m('~', ${lead})).s(m('saw', 30)).midiin('K').p('$lead');\ns(m('bd*4, sd', ${drums})).midiin('P').p('$drums');\nreturn s(m('hh*8', ${hats})).p('$hats');`;
	const out = midiInTranspiled(code, output, 'keys');
	assert.equal(
		out,
		`(await keys("K", "note", [], {})).s(m('saw', 30)).midiin('K').p('$lead');\nstack(s(m('bd*4, sd', ${drums})), (await keys("P", "s", ["bd","sd"], {}))).midiin('P').p('$drums');\nreturn s(m('hh*8', ${hats})).p('$hats');`,
	);
	// Without .midiin, nothing changes; code that does not parse, nothing changes.
	assert.equal(midiInTranspiled('$a: s("bd")', "s(m('bd', 7)).p('$a')", 'keys'), "s(m('bd', 7)).p('$a')");
	assert.equal(midiInTranspiled('$a: s("bd"', 'x', 'keys'), 'x');
});

test('a string with an escaped quote in the transpiled output is still found', () => {
	const code = '$a: s("~"/*off "bd"*/).midiin(\'K\')';
	const at = code.indexOf('"~"');
	assert.equal(midiInTranspiled(code, `s(m('~', ${at})).p('$a')`, 'k'), `(await k("K", "s", ["bd"], {})).p('$a')`);
	assert.equal(midiInTranspiled(code, `s(m('it\\'s', 99), m('~', ${at})).p('$a')`, 'k').includes('(await k('), false);
});

test('L writes .midiin on the REC IN port and takes it away again, one edit each', () => {
	const on = apply(song, liveEdits(song, 1, 'Pads'));
	assert.match(on, /\$drums: s\("~"\/\*off "bd\*4, hh\*8"\*\/\)\.midiin\('Pads'\)/);
	assert.deepEqual(liveChains(on), [1]);
	assert.equal(apply(on, liveEdits(on, 1, 'Pads')).replace(MIDIIN_SNIPPET, ''), song);
	// The computer keyboard plays no part: every input instead.
	assert.match(apply(song, liveEdits(song, 0, 'keys')), /\.midiin\('all'\)/);
	assert.deepEqual(liveChains('$a: s("bd"'), []);
});

test('a drum part plays its input through its pads; an armed part is monitored without .midiin', () => {
	const code = '// @pads bd=40\n$drums: s("bd sd")\n$lead: note("c3")\n';
	const drums = code.indexOf('"bd sd"');
	const lead = code.indexOf('"c3"');
	const output = `s(m('bd sd', ${drums})).p('$drums');\nreturn note(m('c3', ${lead})).p('$lead');`;
	const monitored = midiInTranspiled(code, output, 'k', { chain: 0, port: 'all' });
	assert.equal(monitored, `stack(s(m('bd sd', ${drums})), (await k("all", "s", ["bd","sd"], {"bd":40}))).p('$drums');\nreturn note(m('c3', ${lead})).p('$lead');`);
	assert.equal(midiInTranspiled(code, output, 'k', { chain: 1, port: 'K' }).includes('stack(note('), true);
});

test('the transpiler wrapper leaves a song without .midiin as upstream gives it, and rewrites one with it', () => {
	const upstream = (code: string) => ({ output: code === 'a' ? 'A' : "(m('~', 13)).midiin('K').p('$lead')", extra: 1 });
	const plain = upstream('a');
	const wrapped = transpileWithMidiIn((code) => (code === 'a' ? plain : upstream(code)), 'keys', () => undefined);
	assert.equal(wrapped('a'), plain);
	const code = `$lead: note("~").midiin('K')`;
	const result = wrapped(code);
	assert.equal(result.extra, 1);
	assert.equal(result.output, midiInTranspiled(code, upstream(code).output, 'keys'));
});

const clipSong = 'const BASS = { A: "c2 e2", B: "g2" }\n$bass: n("<A@2 ~ B>".pickRestart(BASS)).scale("c:minor")\n$hats: s("hh*8")\n';

test('a part in clip form: MIDI in keeps its whole selector in the comment, every clip off, and puts it back', () => {
	const on = apply(clipSong, midiInEdits(clipSong, 0, 'K'));
	assert.match(on, /\$bass: n\("~"\/\*off "<A@2 ~ B>"\.pickRestart\(BASS\)\*\/\)\.scale\("c:minor"\)\.midiin\('K'\)\n/);
	// The clips object is untouched: no clip is turned off on its own.
	assert.match(on, /const BASS = \{ A: "c2 e2", B: "g2" \}/);
	const source = readClipSource(on, 0);
	assert.ok(source?.off);
	assert.deepEqual(source?.clips, ['A', 'B']);
	assert.equal(source?.literal?.text, 'c2 e2');
	assert.equal(apply(on, midiInEdits(on, 0, undefined)).replace(MIDIIN_SNIPPET, ''), clipSong);
	// L the same.
	const live = apply(clipSong, liveEdits(clipSong, 0, 'K'));
	assert.equal(apply(live, liveEdits(live, 0, 'K')).replace(MIDIIN_SNIPPET, ''), clipSong);
});

test('the LED of a part in clip form turns all its clips off and on, one edit each', () => {
	const off = apply(clipSong, generatorToggleEdits(clipSong, 0));
	assert.match(off, /n\("~"\/\*off "<A@2 ~ B>"\.pickRestart\(BASS\)\*\/\)/);
	assert.equal(readClipSource(off, 0)?.off !== undefined, true);
	assert.equal(apply(off, generatorToggleEdits(off, 0)), clipSong);
	// A drum part in clip form is still drums when off.
	const drums = 'const D = { A: "bd*4", B: "bd sd" }\n$drums: s("<A B>".pickRestart(D))\n';
	const quiet = apply(drums, generatorToggleEdits(drums, 0));
	assert.match(quiet, /s\("~"\/\*off "<A B>"\.pickRestart\(D\)\*\/\)/);
	assert.equal(readClipSource(quiet, 0)?.kind, 'drums');
	assert.equal(apply(quiet, generatorToggleEdits(quiet, 0)), drums);
});

test('the Arrangement still reads the clips of a part whose notes are off, and edits land in the comment', () => {
	const off = apply(clipSong, generatorToggleEdits(clipSong, 0));
	const form = partForm(off, 0);
	assert.equal(form.form, 'clips');
	if (form.form !== 'clips') return;
	assert.deepEqual(form.clips.runs.map((run) => run.key ?? '~'), ['A', '~', 'B']);
	assert.equal(off.slice(form.clips.selector.from, form.clips.selector.to), '<A@2 ~ B>');
	assert.equal(litCode(off).length, off.length);
	// A clip renamed: the off selector follows, still off.
	const renamed = clipGesture(off, 0, { op: 'rename', key: 'A', to: 'Low' }, 4);
	assert.ok('code' in renamed);
	assert.match(renamed.code, /n\("~"\/\*off "<Low@2 ~ B>"\.pickRestart\(BASS\)\*\/\)/);
	// Anything else in an off comment is not a selector.
	assert.deepEqual(offSelectors('$a: n("~"/*off "c3 e3"*/)\n$b: n("~"/*off nonsense here*/)'), []);
});

test('a clips selector that holds */ is refused, and nothing is written', () => {
	const code = 'const B = { A: "c2" }\n$bass: n("<A>".pickRestart(B /* x */)).scale("c:minor")\n';
	const result = midiInEdits(code, 0, 'K');
	assert.ok('refused' in result);
	assert.match(result.refused, /\*\//);
	assert.ok('refused' in generatorToggleEdits(code, 0));
});

test('the engine plays the input in place of an off clip part, and beside an on one', () => {
	const off = 'const B = { A: "c2" }\n$bass: n("~"/*off "<A>".pickRestart(B)*/).scale("c:minor").midiin(\'K\')';
	const at = off.indexOf('"~"');
	assert.equal(midiInTranspiled(off, `n(m('~', ${at})).scale(x).midiin('K')`, 'k'), `(await k("K", "n", [], {})).scale(x).midiin('K')`);
	const on = 'const B = { A: "c2" }\n$bass: n("<A>".pickRestart(B)).scale("c:minor").midiin(\'K\')';
	const sel = on.indexOf('"<A>"');
	assert.equal(
		midiInTranspiled(on, `n(m('<A>', ${sel}).pickRestart(B)).scale(x).midiin('K')`, 'k'),
		`stack(n(m('<A>', ${sel}).pickRestart(B)), (await k("K", "n", [], {}))).scale(x).midiin('K')`,
	);
});
