import assert from 'node:assert/strict';
import test from 'node:test';
import { type ActivityReport, songSections } from './arrangement.ts';
import { readChains, type MixerModel } from './chains.ts';
import { parseArrangement } from './controls.ts';
import { partExpression, partLanes } from './partLanes.ts';

const lanesOf = (code: string) => {
	const model = readChains(code) as MixerModel;
	return partLanes(code, model, songSections(parseArrangement(code).sections), undefined);
};

test('a bare stack gives a lane per member; a mask is read as its clips', () => {
	const code = `stack(\n  // kick\n  s("bd*4").mask("<0!3 1 0!4>"),\n  // hats\n  s("hh*8"),\n).room(.3)\n`;
	const { tracks, lanes, parts } = lanesOf(code);
	assert.deepEqual(tracks.map((t) => [t.label, t.name]), [['/0', 'kick'], ['/1', 'hats']]);
	assert.equal(lanes[0]!.form, 'runs');
	assert.deepEqual(lanes[0]!.clips.map((c) => [c.start, c.bars]), [[3, 1]]);
	assert.equal(lanes[1]!.form, 'runs', 'no form yet: its first cut writes one');
	assert.deepEqual(lanes[1]!.clips.map((c) => [c.start, c.bars]), [[0, 8]], 'the whole song, before any sampling');
	assert.equal(code.slice(partExpression(code, parts[1]!)!.start, partExpression(code, parts[1]!)!.end), 's("hh*8")');
});

test('our clip form stays as it was, a plain part is plain, an endless song is 32 bars', () => {
	const code = `const BASS = { A: "c2 eb2" }\n$bass: note("<A@4 ~@4>".pickRestart(BASS))\n$lead: note("c4 e4")\n`;
	const { lanes } = lanesOf(code);
	assert.equal(lanes[0]!.form, 'clips');
	assert.deepEqual(lanes[0]!.keys, ['A']);
	assert.equal(lanes[1]!.form, 'plain');
	assert.equal(songSections(parseArrangement('$: s("bd")\n').sections)[0]!.cycles, 32);
});

const STACK = '$high: stack(ring, edge, glint)\n';

test('a member of a stack is named by its const, and its S is lit while the others are hushed', () => {
	assert.deepEqual(lanesOf(STACK).tracks.map((t) => [t.name, t.muted, t.solo]), [['ring', false, false], ['edge', false, false], ['glint', false, false]]);
	const solo = lanesOf('$high: stack(ring, edge.hush(), glint.hush())\n').tracks;
	assert.deepEqual(solo.map((t) => [t.name, t.muted, t.solo]), [['ring', false, true], ['edge', true, false], ['glint', true, false]]);
});

const BASS = (selector: string) => `// @length 12\nconst BASS = { A: "c2 eb2", B: "g2" }\n$bass: note("${selector}".pickRestart(BASS))\n`;

/** What the engine reports of `code`: a note at the start of each bar in `bars`. */
const reportOf = (code: string, bars: number[]): ActivityReport => ({
	code,
	sections: songSections(parseArrangement(code).sections),
	sampled: Array.from({ length: 12 }, (_, bar) => bar),
	chains: [{ chain: '$bass', bars: bars.map((bar) => ({ bar, count: 1, hits: [{ t: 0, p: 36 }] })) }],
	ms: 1,
});

const picturesAfter = (code: string, report: ActivityReport) =>
	partLanes(code, readChains(code) as MixerModel, songSections(parseArrangement(code).sections), report).lanes[0]!.clips.map((c) => [c.key, c.start, c.bars, c.notes.map((n) => n.x * c.bars)]);

test('a moved clip keeps its picture until the engine samples the new text', () => {
	const report = reportOf(BASS('<A@4 ~@8>'), [0, 1, 2, 3]);
	assert.deepEqual(picturesAfter(BASS('<~@8 A@4>'), report), [['A', 8, 4, [0, 1, 2, 3]]]);
	// A copy, a longer clip and a shorter one.
	assert.deepEqual(picturesAfter(BASS('<A@4 ~@4 A@4>'), report).map((c) => c[3]), [[0, 1, 2, 3], [0, 1, 2, 3]]);
	assert.deepEqual(picturesAfter(BASS('<A@6 ~@6>'), report), [['A', 0, 6, [0, 1, 2, 3, 4, 5]]]);
	assert.deepEqual(picturesAfter(BASS('<A@2 ~@10>'), report), [['A', 0, 2, [0, 1]]]);
});

test('a new clip is empty before the sampling, also where another clip was', () => {
	const report = reportOf(BASS('<A@4 ~@8>'), [0, 1, 2, 3]);
	assert.deepEqual(picturesAfter(BASS('<B@1 ~@3 A@4 ~@4>'), report), [['B', 0, 1, []], ['A', 4, 4, [0, 1, 2, 3]]]);
});
