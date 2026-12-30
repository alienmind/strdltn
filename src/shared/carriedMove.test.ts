// A moved clip sounds at its new place as it did at its old one, level and modulation too, checked against upstream.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import type { ClipGesture } from './clipEdit.ts';
import { parseArrangement } from './controls.ts';
import { partGesture } from './partGesture.ts';
import { songParts } from './songParts.ts';
import { splitStack } from './stackSplit.ts';

const VOICES = `// @length 24
const ring = note("c4 e4").s("sine")
const edge = note("<g4 a4 b4>*2").s("triangle").gain(.5)
// Two bells
$high: stack(ring, edge).postgain("<0@12 0.2@4 0.3@4 0@4>").lpf(sine.slow(7).range(200, 2000)).orbit(3)
$kick: s("bd*4")
`;
const SHOWN = [{ start: 12, bars: 8 }];

function done(code: string, part: number, gesture: ClipGesture, shown?: { start: number; bars: number }[]) {
	const result = partGesture(code, part, gesture, 'arrange', undefined, shown);
	assert.ok(!('refused' in result), JSON.stringify(result));
	return result;
}

/** Each audible note of the song with all its values, in bars from `from`. `chain`: of one part. */
async function heard(code: string, from: number, bars: number, chain?: string): Promise<string[]> {
	const { parts, error } = await upstreamSong(code, from + bars);
	assert.equal(error, undefined);
	const short = (value: unknown) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);
	return parts
		.filter((p) => chain === undefined || p.chain === chain)
		.flatMap((p) => p.haps)
		.filter((h) => h.begin >= from && h.value.postgain !== 0 && h.value.gain !== 0)
		.map((h) => `${short(h.begin - from)} ${JSON.stringify(Object.entries(h.value).sort().map(([key, value]) => [key, short(value)]))}`)
		.sort();
}

test('a stack as a part per voice plays the same notes', async () => {
	const split = splitStack(VOICES, 0);
	assert.ok('code' in split, JSON.stringify(split));
	assert.match(split.code, /\n\$ring: ring\.postgain\(.*\n\$edge: edge\.postgain\(.*\n\$kick/);
	assert.deepEqual(await heard(split.code, 0, 24), await heard(VOICES, 0, 24));
});

test('a voice of a stack is moved with its level and its filter, and the others stay', async () => {
	const { code, notice } = done(VOICES, 1, { op: 'move', start: 12, bars: 8, to: 3 }, SHOWN);
	assert.deepEqual(songParts(code).map((p) => p.name), ['ring', 'edge', 'kick']);
	assert.match(code, /\$edge: arrange\(\[3, silence\], \[8, edgePart\.ribbon\(12, 8\)\], \[13, silence\]\)/);
	assert.match(notice ?? '', /edge is a part of its own now/);
	const before = await heard(splitOf(VOICES), 12, 8, '$edge');
	assert.equal(before.length, 16);
	assert.deepEqual(await heard(code, 3, 8, '$edge'), before);
	assert.deepEqual(await heard(code, 0, 24, '$ring'), await heard(splitOf(VOICES), 0, 24, '$ring'));
	// The next move is in the blocks: no second notice and no second comment.
	const again = done(code, 1, { op: 'move', start: 3, bars: 8, to: 5 });
	assert.equal(again.notice, undefined);
	assert.equal(again.code.split('Before it was').length, 2);
	assert.deepEqual(await heard(again.code, 5, 8, '$edge'), before);
});

const splitOf = (code: string) => {
	const split = splitStack(code, 0);
	assert.ok('code' in split);
	return split.code;
};

test('the old code stays as a comment that Ctrl+/ brings back, also of several lines', () => {
	const { code } = done(VOICES, 1, { op: 'move', start: 12, bars: 8, to: 3 }, SHOWN);
	assert.ok(code.includes(`// Before it was arranged in blocks:\n// ${VOICES.split('\n')[4]}\n// Two bells\n$ring: `), code);
	const lines = '// @length 8\n$a: note("<c d>")\n  .s("saw")\n';
	assert.ok(done(lines, 0, { op: 'move', start: 0, bars: 4, to: 4 }, [{ start: 0, bars: 4 }]).code.includes('// $a: note("<c d>")\n//   .s("saw")\n'));
	assert.deepEqual(parseArrangement(code).sections, parseArrangement(VOICES).sections);
});

const MASKED = '// @length 24\nconst low = "<1@8 0@4 1@8 0@4>"\n$bass: note("c2*4").s("sine").gain("<0.2@4 0.4@4 0.6@16>").mask(low)\n';

test('a masked part with a level that changes is moved with that level', async () => {
	const { code } = done(MASKED, 0, { op: 'move', start: 0, bars: 8, to: 12 });
	assert.match(code, /\$bass: arrange\(\[12, silence\], \[8, bass\.ribbon\(0, 8\)\], \[4, silence\]\)/);
	assert.deepEqual(await heard(code, 12, 8), await heard(MASKED, 0, 8));
	const copied = done(MASKED, 0, { op: 'duplicate', start: 12, bars: 4 }).code;
	assert.deepEqual(await heard(copied, 0, 8), await heard(MASKED, 0, 8));
});

test('a masked part that is the same in every bar keeps its mask', () => {
	const { code, notice } = done('// @length 8\n$k: s("bd*4").mask("<1@2 0@6>")\n', 0, { op: 'move', start: 0, bars: 2, to: 4 });
	assert.match(code, /\.mask\("<0@2 0@2 1@2 0@2>"\)/);
	assert.equal(notice, undefined);
});

test('a voice whose level cannot be given to it alone is refused, not moved into silence', () => {
	const drawn = VOICES.replace('.orbit(3)', '.arp("0 1")');
	const result = partGesture(drawn, 1, { op: 'move', start: 12, bars: 8, to: 3 }, 'arrange', undefined, SHOWN);
	assert.ok('refused' in result && /\.arp\(\)/.test(result.refused));
});

test('mute, solo and comments of the stack go to the voices', () => {
	const split = splitStack('_$x: stack(\n  // kick\n  s("bd"),\n  // loud on purpose\n  // hats\n  s("hh").hush(),\n).gain(.5)\n', 0);
	assert.ok('code' in split);
	assert.equal(split.code, '_$kick: s("bd").gain(.5)\n// loud on purpose\n_$hats: s("hh").gain(.5)\n');
});

test('edge of the demo On My Way to Hell is heard at bar 33 as at bar 113', async () => {
	const demo = readFileSync(new URL('../../content/demos/on-my-way-to-hell.strudel', import.meta.url), 'utf8');
	const index = songParts(demo).findIndex((p) => p.name === 'edge');
	const { code } = done(demo, index, { op: 'move', start: 112, bars: 64, to: 32 }, [{ start: 112, bars: 64 }]);
	const levels = /\$edge: arrange\(\[32, silence\], \[64, edgePart\.ribbon\(112, 64\)\], \[86, silence\]\)/;
	assert.match(code, levels);
	assert.match(code, /const edgePart = edge\.postgain\("<0@112 0\.19@16/);
	assert.deepEqual(parseArrangement(code).sections, parseArrangement(demo).sections);
});

test('a clip that a mask lets through gets a name, and the part plays the same', async () => {
	const song = '// @length 16\nconst on = "<0@4 1@6 0@2 1@4>"\n$kick: s("bd*4").gain(.3).mask(on).orbit(1)\n$bass: note("<c2 e2 g2>*2").mask("<1@8 0@8>").s("sine")\n';
	const kick = done(song, 0, { op: 'rename', key: '1', to: 'Kick', start: 4 });
	assert.match(kick.code, /const Kick = kick\n\$kick: arrange\(\[4, silence\], \[6, Kick\], \[2, silence\], \[4, kick\]\)/);
	assert.match(kick.notice ?? '', /arranged in blocks/);
	assert.deepEqual(await heard(kick.code, 0, 16), await heard(song, 0, 16));
	const bass = done(song, 1, { op: 'rename', key: '1', to: 'Low', start: 0 });
	assert.match(bass.code, /const Low = /);
	assert.deepEqual(await heard(bass.code, 0, 16), await heard(song, 0, 16));
	const cell = partGesture(song, 0, { op: 'rename', key: 'A', to: 'Kick' }, 'arrange', undefined, undefined, true);
	assert.ok('code' in cell && /pickRestart\(KICK\)/.test(cell.code), JSON.stringify(cell));
});
