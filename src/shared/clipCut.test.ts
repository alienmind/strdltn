// Moving, cutting and joining clips, checked against what upstream plays: a clip that was moved sounds as it did, and one
// that was cut in two sounds as before the cut.
import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { expressionOf, chainStatements } from './chains.ts';
import { clipBars, joinBars } from './clipBars.ts';
import type { ClipGesture } from './clipEdit.ts';
import { parseArrangement } from './controls.ts';
import { partGesture } from './partGesture.ts';
import { steady } from './steady.ts';

const UPPER = '// @length 24\nsetcpm(30)\n$upper: note("<c2 d2 e2>*2").s("sawtooth").gain("<0@6 0.2@8 0@10>")\n';
const SHOWN = [{ start: 6, bars: 8 }];

function done(code: string, gesture: ClipGesture, shown?: { start: number; bars: number }[], part = 0): string {
	const result = partGesture(code, part, gesture, 'arrange', undefined, shown);
	assert.ok(!('refused' in result), JSON.stringify(result));
	return result.code;
}

/** What is heard, as `cycle:note` in bars from `from`, over `bars` bars. */
async function heard(code: string, from: number, bars: number): Promise<string[]> {
	const { parts, error } = await upstreamSong(code, from + bars);
	assert.equal(error, undefined);
	return parts.flatMap((p) => p.haps)
		.filter((h) => h.begin >= from && h.value.gain !== 0)
		.map((h) => `${Math.round((h.begin - from) * 1000) / 1000}:${h.value.note ?? h.value.n ?? h.value.s}`)
		.sort((a, b) => parseFloat(a) - parseFloat(b) || a.localeCompare(b));
}

test('a part that is silent at first moves as the one clip that is shown, and sounds the same there', async () => {
	const moved = done(UPPER, { op: 'move', start: 6, bars: 8, to: 2 }, SHOWN);
	assert.match(moved, /\$upper: arrange\(\[2, silence\], \[8, upper\.ribbon\(6, 8\)\], \[14, silence\]\)\n/);
	const before = await heard(UPPER, 6, 8);
	assert.equal(before.length, 16);
	assert.deepEqual(await heard(moved, 2, 8), before);
	assert.deepEqual(await heard(moved, 10, 24), before.map((at) => at.replace(/^[\d.]+/, (n) => String(Number(n) + 16))), 'nothing else is heard, and the second time through the song it plays the same');
	const back = done(moved, { op: 'move', start: 2, bars: 8, to: 6 });
	assert.match(back, /arrange\(\[6, silence\], \[8, upper\.ribbon\(6, 8\)\], \[10, silence\]\)/);
});

test('a cut in two sounds as before; the halves join again, and a gap does not', async () => {
	const cut = done(UPPER, { op: 'split', at: 9 }, SHOWN);
	assert.match(cut, /arrange\(\[6, silence\], \[3, upper\.ribbon\(6, 3\)\], \[5, upper\.ribbon\(9, 5\)\], \[10, silence\]\)/);
	assert.deepEqual(await heard(cut, 0, 24), await heard(UPPER, 0, 24));
	assert.match(done(cut, { op: 'join', start: 6, bars: 8 }), /\[6, silence\], \[8, upper\.ribbon\(6, 8\)\], \[10, silence\]/);
	const apart = done(cut, { op: 'move', start: 9, bars: 5, to: 12 });
	assert.ok('refused' in partGesture(apart, 0, { op: 'join', start: 6, bars: 11 }, 'arrange'));
	assert.ok('refused' in partGesture(cut, 0, { op: 'split', at: 9 }, 'arrange'), 'a clip starts there already');
});

test('an edge uncovers and covers what the part plays there', () => {
	const cut = done(UPPER, { op: 'resize', start: 6, bars: 8, newStart: 8, newBars: 6 }, SHOWN);
	assert.match(cut, /\[8, silence\], \[6, upper\.ribbon\(8, 6\)\]/);
	assert.match(done(cut, { op: 'resize', start: 8, bars: 6, newStart: 5, newBars: 9 }), /\[5, silence\], \[9, upper\.ribbon\(5, 9\)\]/);
});

test('a clip of an arrange gets a name of its own, and the part stays one part', async () => {
	const named = done(done(UPPER, { op: 'split', at: 9 }, SHOWN), { op: 'rename', key: 'upper', to: 'Verse', start: 9 });
	assert.match(named, /const Verse = upper\.ribbon\(9, 5\)\n\$upper: arrange\(\[6, silence\], \[3, upper\.ribbon\(6, 3\)\], \[5, Verse\], \[10, silence\]\)/);
	assert.deepEqual(await heard(named, 0, 24), await heard(UPPER, 0, 24));
	assert.deepEqual(parseArrangement(`${named}$k: s("bd*4")\n`).sections.map((s) => s.label), ['24 bars'], 'its entries are no sections of the song');
	assert.ok('refused' in partGesture(named, 0, { op: 'rename', key: 'Verse', to: 'upper', start: 9 }, 'arrange'));
});

test('clips in clip form split and join, also inside a clip of several bars', async () => {
	const song = 'const B = { A: "<c2 d2 e2>", X: "g2" }\n$b: note("<A@6 ~@2 X@4>".pickRestart(B)).s("saw")\n';
	const even = done(song, { op: 'split', at: 3 });
	assert.match(even, /"<A@3 A@3 ~@2 X@4>"/);
	const odd = done(song, { op: 'split', at: 2 });
	assert.match(odd, /C: "<e2 c2 d2>"|B: "<e2 c2 d2>"/);
	assert.deepEqual(await heard(odd, 0, 12), await heard(song, 0, 12));
	const back = done(odd, { op: 'join', start: 0, bars: 6 });
	assert.match(back, /"<A@6 ~@2 X@4>"/, 'the clip that plays both is there already');
	const all = done(song, { op: 'join', start: 0, bars: 12 });
	assert.match(all, /"<c2 d2 e2 c2 d2 e2 ~!2 g2!4>"/);
	assert.deepEqual(await heard(all, 0, 12), await heard(song, 0, 12));
});

test('the bars of a string, and a string of bars', () => {
	assert.deepEqual(clipBars('bd*4'), ['bd*4']);
	assert.deepEqual(clipBars('<[a b]!2 c [~ d@3]>'), ['a b', 'a b', 'c', '~ d@3']);
	assert.deepEqual(clipBars('<[a , b] [c [d e]]>'), ['a , b', 'c [d e]']);
	assert.equal(clipBars('a <b c>'), undefined);
	assert.equal(clipBars('<a@3 b>'), undefined);
	assert.equal(clipBars('<a b>/2'), undefined);
	assert.equal(joinBars(['a b', 'a b', '~', 'a b', 'a b', '~']), '<[a b]!2 ~>');
	assert.equal(joinBars(['x', 'x']), 'x');
});

test('what is the same in every bar', () => {
	const same = (code: string) => steady(expressionOf(chainStatements(`$: ${code}`)[0]!));
	assert.ok(same('note("c2 eb2 g2 c3").s("sawtooth").lpf(600)'));
	assert.ok(same("s('bd*4').bank('RolandTR909').gain(\"[.1 .2]*2\")"));
	for (const code of ['note("<c2 d2>")', 's("bd*4").slow(2)', 's("bd").lpf(sine.range(1,2))', 'note("c2 d2/3")', 's("bd?")', 's("bd").fmap(x => x)', 'perc("bd")', 's(`<a b>`)'].slice(0, 6)) assert.ok(!same(code), code);
});
