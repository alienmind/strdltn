import assert from 'node:assert/strict';
import test from 'node:test';
import { songSections } from './arrangement.ts';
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
