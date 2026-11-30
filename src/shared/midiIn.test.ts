import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from './chains.ts';
import { readClipSource } from './clip.ts';
import { generatorToggleEdits, MIDIIN_SNIPPET, midiInEdits, midiInTranspiled, readMidiIn } from './midiIn.ts';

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
		`(await keys("K", "note", [])).s(m('saw', 30)).midiin('K').p('$lead');\nstack(s(m('bd*4, sd', ${drums})), (await keys("P", "s", ["bd","sd"]))).midiin('P').p('$drums');\nreturn s(m('hh*8', ${hats})).p('$hats');`,
	);
	// Without .midiin, nothing changes; code that does not parse, nothing changes.
	assert.equal(midiInTranspiled('$a: s("bd")', "s(m('bd', 7)).p('$a')", 'keys'), "s(m('bd', 7)).p('$a')");
	assert.equal(midiInTranspiled('$a: s("bd"', 'x', 'keys'), 'x');
});

test('a string with an escaped quote in the transpiled output is still found', () => {
	const code = '$a: s("~"/*off "bd"*/).midiin(\'K\')';
	const at = code.indexOf('"~"');
	assert.equal(midiInTranspiled(code, `s(m('~', ${at})).p('$a')`, 'k'), `(await k("K", "s", ["bd"])).p('$a')`);
	assert.equal(midiInTranspiled(code, `s(m('it\\'s', 99), m('~', ${at})).p('$a')`, 'k').includes('(await k('), false);
});
