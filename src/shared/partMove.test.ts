import assert from 'node:assert/strict';
import test from 'node:test';
import { copyPart, moveChain, movePart, type PartEdit, pastePart, removePart, renamePart } from './partMove.ts';
import { readChains } from './chains.ts';
import { songParts } from './songParts.ts';

const done = (edit: PartEdit) => ('refused' in edit ? assert.fail(edit.refused) : edit);
const names = (code: string) => songParts(code).map((part) => part.name).join(' ');
const colors = (code: string) => {
	const model = readChains(code);
	return 'error' in model ? assert.fail(model.error) : Object.fromEntries(model.chains.map((chain) => [chain.name, chain.colorName]));
};
const clip = (code: string, column: number) => {
	const copied = copyPart(code, column);
	return 'refused' in copied ? assert.fail(copied.refused) : copied;
};

const COLORED = '// @title Test\n// @color coral\n$kick: s("bd*4")\n\n// the hats\n// @color sky\n$hats: s("hh*8") // busy\n\n// @color lime\n$bass: note("c2")\n';

test('partMove: a part takes its comments along, the tags of the song stay on top', () => {
	const left = done(movePart(COLORED, 1, 0));
	assert.equal(left.code, '// @title Test\n// the hats\n// @color sky\n$hats: s("hh*8") // busy\n\n// @color coral\n$kick: s("bd*4")\n\n// @color lime\n$bass: note("c2")\n');
	assert.deepEqual(left.order, [1, 0, 2]);
	const last = done(movePart(COLORED, 0, 3));
	assert.equal(names(last.code), 'hats bass kick');
	assert.deepEqual(last.order, [1, 2, 0]);
});

test('moveChain: a strip of the Faders moves its whole part, also a stack with a column per voice', () => {
	const song = '$a: s("bd")\n\n$drums: stack(\n  s("hh"),\n  s("cp"),\n)\n\n$b: note("c2")\n';
	const first = done(moveChain(song, '$drums', 1, 0));
	assert.equal(first.code.replaceAll(/\/\/ @color.*\n/g, ''), '$drums: stack(\n  s("hh"),\n  s("cp"),\n)\n\n$a: s("bd")\n\n$b: note("c2")\n');
	assert.deepEqual(first.order, [1, 2, 0, 3]);
	assert.deepEqual(done(moveChain(song, '$drums', 1, 3)).order, [0, 3, 1, 2]);
	assert.deepEqual(colors(first.code), colors(song));
	assert.deepEqual(done(moveChain(COLORED, '$hats', 1, 0)), done(movePart(COLORED, 1, 0)));
});

test('moveChain: a song that changed meanwhile is left alone', () => {
	assert.deepEqual(moveChain(COLORED, '$drums', 1, 0), { refused: 'the song changed meanwhile' });
});

test('partMove: a move to its own place changes nothing', () => {
	assert.equal(done(movePart(COLORED, 1, 1)).code, COLORED);
	assert.equal(done(movePart(COLORED, 1, 2)).code, COLORED);
});

test('partMove: line endings of Windows stay', () => {
	const { code } = done(movePart(COLORED.replaceAll('\n', '\r\n'), 2, 0));
	assert.equal(names(code), 'bass kick hats');
	assert.equal(/[^\r]\n/.test(code), false);
});

test('partMove: a part never goes above what it reads, the others go below it', () => {
	const song = '$kick: s("bd")\n\nconst line = "c2 e2"\n\n$bass: note(line)\n\nregister("wob", (p) => p.fast(2))\n$lead: note("c").wob()\n';
	const bass = done(movePart(song, 1, 0)).code;
	assert.equal(names(bass), 'bass kick lead');
	assert.ok(bass.indexOf('const line') < bass.indexOf('$bass:'));
	const lead = done(movePart(song, 2, 0)).code;
	assert.equal(names(lead), 'lead kick bass');
	assert.ok(lead.indexOf('register') < lead.indexOf('$lead:'));
	// The parts that pass a moved one go up a place: not above what they read either.
	const kick = done(movePart(song, 0, 2)).code;
	assert.equal(names(kick), 'bass kick lead');
	assert.ok(kick.indexOf('const line') < kick.indexOf('$bass:'));
});

test('partMove: the parts keep the colors that came from their place', () => {
	const song = '$a: s("bd")\n$b: s("hh")\n$c: s("cp")\n';
	assert.deepEqual(colors(done(movePart(song, 2, 0)).code), colors(song));
	assert.equal(colors(done(removePart(song, 0)).code).c, colors(song).c);
});

test('partMove: a voice moves inside its stack with the comment that names it', () => {
	const song = '$drums: stack(\n\ts("bd*4"), // kick\n\t// the snare\n\ts("~ sd"),\n\ts("hh*8")\n).room(.2)\n$bass: note("c2")\n';
	const { code } = done(movePart(song, 2, 0));
	assert.equal(names(code), 'hh kick the snare bass');
	assert.equal(code, '$drums: stack(\n\ts("hh*8"),\n\ts("bd*4"), // kick\n\t// the snare\n\ts("~ sd"),\n).room(.2)\n$bass: note("c2")\n');
	assert.equal(done(movePart('$d: stack(s("bd"), s("hh"))', 1, 0)).code, '$d: stack(s("hh"), s("bd"))');
});

test('partMove: a voice that leaves its stack is a part of its own', () => {
	const { code, order } = done(movePart('$d: stack(s("bd"), s("hh")).room(.2)\n$bass: note("c2")\n', 0, 3));
	assert.equal(names(code), 'hh bass bd');
	assert.match(code, /\$bd: s\("bd"\)\.room\(\.2\)/);
	assert.deepEqual(order, [1, 2, 0]);
});

test('partMove: a part dropped between two voices goes past their stack', () => {
	assert.equal(names(done(movePart('$a: s("cp")\n$d: stack(s("bd"), s("hh"))\n$z: s("sd")\n', 3, 2)).code), 'a z bd hh');
});

test('partMove: Cut and Paste gives the part back', () => {
	const cut = done(removePart(COLORED, 1)).code;
	assert.equal(names(cut), 'kick bass');
	assert.equal(done(pastePart(cut, clip(COLORED, 1), 1)).code, COLORED);
});

test('partMove: a voice is taken out of its stack', () => {
	assert.equal(done(removePart('$d: stack(s("bd"), s("hh"), s("cp"))', 1)).code, '$d: stack(s("bd"), s("cp"))');
});

test('partMove: a copy has a free name, and clips of its own', () => {
	const song = 'const kicks = { A: "bd*4", B: "bd*2" }\n$kick: "<A@2 B@2>".pickRestart(kicks).s()\n$bass: note("c2")\n';
	const { code, order } = done(pastePart(song, clip(song, 0), 1));
	assert.equal(names(code), 'kick kick2 bass');
	assert.deepEqual(order, [0, undefined, 1]);
	assert.match(code, /const kick2 = \{ A: "bd\*4", B: "bd\*2" \}/);
	assert.match(code, /pickRestart\(kick2\)/);
	assert.ok(code.indexOf('const kick2') < code.indexOf('$kick2:'));
	assert.match(done(pastePart(code, clip(song, 0), 0)).code, /\$kick3:/);
});

test('partMove: into another song a part brings what it reads', () => {
	const copied = clip('const root = "c2"\nconst line = root + " e2"\n$bass: note(line)\n', 0);
	const { code } = done(pastePart('$kick: s("bd")\n', copied, 0));
	assert.equal(names(code), 'bass kick');
	assert.ok(code.indexOf('const root') < code.indexOf('const line'));
	assert.ok(code.indexOf('const line') < code.indexOf('$bass:'));
	assert.equal(names(done(pastePart('', copied, 0)).code), 'bass');
});

test('partMove: a new name keeps mute and solo, and is free', () => {
	assert.equal(done(renamePart('$sine: s("sine")\r\n', 0, 'ring')).code, '$ring: s("sine")\r\n');
	assert.equal(done(renamePart('_$sine: s("sine")', 0, 'my ring')).code, '_$my_ring: s("sine")');
	assert.equal(done(renamePart('S$sine: s("sine")', 0, '$ring')).code, 'S$ring: s("sine")');
	assert.equal(done(renamePart('$: s("bd")\n$: s("hh")', 1, 'hats')).code, '$: s("bd")\n$hats: s("hh")');
	assert.deepEqual(done(renamePart(COLORED, 1, 'tops')).order, [0, 1, 2]);
	assert.ok('refused' in renamePart(COLORED, 1, 'kick'));
	assert.ok('refused' in renamePart(COLORED, 1, '9'));
	assert.ok('refused' in renamePart('s("bd")', 0, 'kick'));
});

test('partMove: what cannot be done says why', () => {
	assert.ok('refused' in movePart('$a: (', 0, 1));
	assert.ok('refused' in movePart('$a: s("bd"); $b: s("hh")', 1, 0));
	assert.ok('refused' in pastePart('s("bd")', clip(COLORED, 0), 0));
});
