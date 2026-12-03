import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSong } from './ast.ts';
import { chainStatements, expressionOf } from './chains.ts';
import { singleEdit, type ClipGesture } from './clipEdit.ts';
import { partRuns } from './partRuns.ts';
import { partRunGesture, playingRuns } from './runGestures.ts';

const ARRAY = `setcps(175 / 60 / 4)
const song = "<0@6 1@6>/4";
$: n(song.pickRestart(["<0*4 [0 ~]>*2", "<2*2 1*2>*2"])).s('supersaw')
$: s("<[~@3 1] 0@4>/4".pickRestart(["<bd ~ sd ~>*8", "<[sd bd]!2>*4"])).bank("tr909")
all(x => x.room(.3))
`;
const HEAD = `$: "<a a b b>".pickRestart({ a: note("c e g"), b: note("d f a") }).s("piano")\n`;
const MASK = `stack(
  // kick
  s("bd*4").mask("<0!3 1 0!12>"),
  // hats
  s("hh*8"),
).room(.3)
`;

const part = (code: string, chain: number) => expressionOf(chainStatements(code)[chain]);
const member = (code: string, index: number) => expressionOf(chainStatements(code)[0]).callee.object.arguments[index];

/** The gesture's result, and the check every edit has: nothing outside the selector (or the part's end) changed. */
function edit(code: string, expression: ReturnType<typeof part>, gesture: ClipGesture, total: number, inside: { from: number; to: number }) {
	const result = partRunGesture(code, { expression }, gesture, total, 'mask');
	assert.ok(!('refused' in result), JSON.stringify(result));
	const change = singleEdit(code, result.code);
	assert.ok(change.from >= inside.from && change.to <= inside.to, `changed ${change.from}-${change.to} outside ${inside.from}-${inside.to}`);
	parseSong(result.code);
	return result.code;
}

test('an array selector shared by a const is read, with the parts that share it', () => {
	const form = partRuns(ARRAY, part(ARRAY, 0))!;
	assert.equal(form.kind, 'array');
	assert.equal(form.constant, 'song');
	assert.deepEqual(form.keys, ['0', '1']);
	assert.deepEqual(playingRuns(form, 48), [{ key: '0', start: 0, bars: 24 }, { key: '1', start: 24, bars: 24 }]);
	// A step that is a sequence of its own (`[~@3 1]`) is not a run: that part has no form we edit.
	assert.equal(partRuns(ARRAY, part(ARRAY, 1)), undefined);
});

test('a delete in an array selector writes a rest in the author style and keeps /N', () => {
	const form = partRuns(ARRAY, part(ARRAY, 0))!;
	const code = edit(ARRAY, part(ARRAY, 0), { op: 'delete', start: 8, bars: 8 }, 48, { from: form.selector.from, to: form.selector.to });
	assert.match(code, /const song = "<0@2 ~@2 0@2 1@6>\/4";/);
});

test('a move in a head-of-chain object selector keeps the object and the bare steps', () => {
	const form = partRuns(HEAD, part(HEAD, 0))!;
	assert.equal(form.kind, 'object');
	const code = edit(HEAD, part(HEAD, 0), { op: 'move', start: 2, bars: 1, to: 0 }, 4, { from: form.selector.from, to: form.selector.to });
	assert.ok(code.startsWith('$: "<b a ~ b>".pickRestart({ a: note("c e g"), b: note("d f a") })'), code);
});

test('a stack member with a mask is edited in its mask, with ! as the author wrote it', () => {
	const kick = member(MASK, 0);
	const form = partRuns(MASK, kick)!;
	assert.equal(form.kind, 'mask');
	assert.deepEqual(playingRuns(form, 16), [{ key: '1', start: 3, bars: 1 }]);
	const code = edit(MASK, kick, { op: 'draw', start: 8, bars: 4 }, 16, { from: form.selector.from, to: form.selector.to });
	assert.match(code, /\.mask\("<0!3 1 0!4 1!4 0!4>"\)/);
});

test('with the mask style, the first cut of a part with no form adds a mask at the end of that part only', () => {
	const hats = member(MASK, 1);
	const code = edit(MASK, hats, { op: 'delete', start: 4, bars: 4 }, 16, { from: hats.end, to: hats.end });
	assert.match(code, /s\("hh\*8"\)\.mask\("<1@4 0@4 1@8>"\),/);
	assert.ok(code.includes('s("bd*4").mask("<0!3 1 0!12>")'));
});

test('a gesture that changes nothing writes nothing', () => {
	const hats = member(MASK, 1);
	const result = partRunGesture(MASK, { expression: hats }, { op: 'draw', start: 0, bars: 4 }, 16, 'mask');
	assert.deepEqual(result, { code: MASK });
});

test('a selector shorter than the song is repeated before the edit, so the other bars play the same', () => {
	const code = edit(HEAD, part(HEAD, 0), { op: 'delete', start: 5, bars: 1 }, 8, { from: 4, to: 17 });
	assert.ok(code.startsWith('$: "<a a b b a ~ b b>"'), code);
});
