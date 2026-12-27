import assert from 'node:assert/strict';
import test from 'node:test';
import { upstream } from '../../test/upstream.ts';
import { cables, changedCycles, cyclesToShow, fadeOf, fates, hapAt, type LensData, type LensHap, numbers, periodOf, pieces, pitchClasses, rowsOf, windowAt } from './lens.ts';

const hap = (b: number, l: string, more: Partial<LensHap> = {}): LensHap => ({ b, e: b + 0.25, l, ...more });
const four = ['a', 'b', 'c', 'd'].map((l, i) => hap(i / 4, l, { at: [i] }));

/** What upstream plays for a pattern of numbers, as the engine reports it. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const played = (pattern: any, cycles: number): LensHap[] =>
	pattern.queryArc(0, cycles).filter((h: { hasOnset(): boolean }) => h.hasOnset()).map((h: { whole: { begin: number; end: number }; value: number; context: { locations?: { start: number }[] } }) => ({ b: Number(h.whole.begin), e: Number(h.whole.end), l: String(h.value), v: Number(h.value), at: h.context.locations?.map((l) => l.start) }));

test('a cable goes from where a note was to where it plays', () => {
	const data: LensData = { before: four, after: [...four].reverse().map((h, i) => ({ ...h, b: i / 4, e: (i + 1) / 4 })), cycles: 1 };
	assert.deepEqual(cables(data, 1).map((c) => [c.from, c.to]), [[0.75, 0], [0.5, 0.25], [0.25, 0.5], [0, 0.75]]);
	assert.deepEqual(cables({ before: [], after: [hap(0, 'x')], cycles: 1 }, 1), [{ to: 0, l: 'x' }]);
});

test("upstream's rev, every and degradeBy read as they play", async () => {
	const { mini } = await upstream();
	const base = mini('0 1 2 3');
	const data = (after: unknown, cycles = 8): LensData => ({ before: played(base, cycles), after: played(after, cycles), cycles });
	assert.deepEqual(cables(data(base.rev()), 1).map((c) => [c.to, c.from]).sort(), [[0, 0.75], [0.25, 0.5], [0.5, 0.25], [0.75, 0]]);
	assert.deepEqual(changedCycles(data(base.lastOf(4, (x: { fast(n: number): unknown }) => x.fast(2)))), [false, false, false, true, false, false, false, true]);
	const thinned = fates(data(base.degradeBy(0.5)), 8);
	assert.equal(thinned.length, 32);
	assert.ok(thinned.every((f) => f.fate === 'kept' || f.fate === 'gone') && thinned.some((f) => f.fate === 'gone'));
	assert.deepEqual(numbers(data(base.add(10)), 1), { before: [0, 1, 2, 3].map((v, i) => ({ b: i / 4, e: (i + 1) / 4, v })), after: [10, 11, 12, 13].map((v, i) => ({ b: i / 4, e: (i + 1) / 4, v })), range: [0, 13] });
});

test('a note laid over is added, one changed in place is changed', () => {
	const after = [...four, hap(0.125, 'a')];
	assert.deepEqual(fates({ before: four, after, cycles: 1 }, 1).map((f) => f.fate), ['kept', 'kept', 'kept', 'kept', 'added']);
	assert.deepEqual(fates({ before: [hap(0, 'a')], after: [hap(0, 'a', { g: 0.5 })], cycles: 1 }, 1).map((f) => f.fate), ['changed']);
});

test('the numbers shown are the ones that changed', () => {
	const before = [hap(0, 'c', { n: 60, g: 1 })];
	assert.deepEqual(numbers({ before, after: [hap(0, 'c', { n: 60, g: 0.5 })], cycles: 1 }, 1)?.range, [0.5, 1]);
	assert.deepEqual(numbers({ before, after: [hap(0, 'c', { n: 72, g: 1 })], cycles: 1 }, 1)?.range, [60, 72]);
	assert.equal(numbers({ before: [hap(0, 'bd')], after: [hap(0, 'bd')], cycles: 1 }, 1), undefined);
});

test('pieces, rows, keys and the cycles worth showing', () => {
	assert.deepEqual(pieces([hap(0, 'amen', { from: 0.5, to: 0.75 }), hap(0.25, 'amen')], 1), [{ b: 0, e: 0.25, from: 0.5, to: 0.75 }, { b: 0.25, e: 0.5, from: 0, to: 1 }]);
	const row = rowsOf([hap(0, 'c', { n: 60 }), hap(0, 'e', { n: 64 })]);
	assert.deepEqual(row(hap(0, 'e', { n: 64 })), { row: 4, rows: 5 });
	assert.deepEqual(rowsOf([hap(0, 'bd'), hap(0, 'sd')])(hap(0, 'sd')), { row: 1, rows: 2 });
	assert.deepEqual(pitchClasses([hap(0, 'c', { n: 60 }), hap(0, 'g', { n: 43 })]), [0, 7]);
	const late: LensData = { before: four, after: [...four, hap(2.5, 'z')], cycles: 8 };
	assert.equal(cyclesToShow(late), 4);
	assert.equal(cyclesToShow({ before: four, after: four, cycles: 8 }), 1);
});

test('a cable follows the note when every note has the same sound and the same last atom', () => {
	const before = [0, 1, 2].map((i) => hap(i / 3, 'triangle', { at: [i, 90] }));
	const after = [2, 1, 0].map((i, slot) => hap(slot / 3, 'triangle', { at: [i, 90, 120] }));
	assert.deepEqual(cables({ before, after, cycles: 1 }, 1).map((c) => Math.round((c.from ?? -1) * 3)), [2, 1, 0]);
});

test('a note whose other controls changed is changed, not kept', () => {
	assert.deepEqual(fates({ before: [hap(0, 'hh')], after: [hap(0, 'hh', { x: 'speed=2' })], cycles: 1 }, 1).map((f) => f.fate), ['changed']);
});

test('the picture shows the cycles the song is in, and stands still while it goes through them', () => {
	const every = Array.from({ length: 8 }, (_, c) => hap(c, String(c % 4)));
	const data: LensData = { before: [], after: every, cycles: 8, base: 40, control: every };
	assert.equal(periodOf(every, 8), 4);
	assert.deepEqual([windowAt(data, 4, 2.5), windowAt(data, 4, 5.5)].map((w) => [w.base, w.cycles, w.after.map((h) => h.b).join(' ')]), [[40, 4, '0 1 2 3'], [44, 4, '0 1 2 3']]);
	// A song before or after the window shows the first cycles, and a last group is never cut short.
	assert.equal(windowAt(data, 4, -3).base, 40);
	assert.equal(windowAt(data, 3, 7).base, 45);
	assert.equal(windowAt(data, 4, 5).control?.length, 4);
	assert.equal(hapAt(every, 2.1)?.l, '2');
	assert.equal(hapAt(every, 2.5), undefined);
});

test('both sides of a crossfade are full in the middle', () => {
	assert.deepEqual([0, 0.5, 1].map((p) => fadeOf(p)), [{ left: 1, right: 0, share: 0 }, { left: 1, right: 1, share: 0.5 }, { left: 0, right: 1, share: 1 }]);
	assert.deepEqual(fadeOf(0.25), { left: 1, right: 0.5, share: 1 / 3 });
});
