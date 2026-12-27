import assert from 'node:assert/strict';
import test from 'node:test';
import { upstream } from '../test/upstream.ts';
import { constName } from './arrangeCut.ts';
import { chainStatements, expressionOf } from './chains.ts';
import { singleEdit, type ClipGesture } from './clipEdit.ts';
import { parseArrangement } from './controls.ts';
import { selectorBounds } from './partClips.ts';
import { partSpan } from './partLanes.ts';
import { partRunGesture } from './runGestures.ts';
import { songParts } from './songParts.ts';

/** The song after `gesture` on part `index` (songParts order), in the default arrange style. */
function cut(code: string, index: number, gesture: ClipGesture, total = 32, style: 'arrange' | 'mask' = 'arrange'): string {
	const span = partSpan(code, songParts(code)[index]!)!;
	const result = partRunGesture(code, span, gesture, total, style);
	assert.ok(!('refused' in result), JSON.stringify(result));
	return result.code;
}

const BASS = 'setcpm(120/4)\n$bass: note("c2 eb2 g2 c3").s("sawtooth").lpf(600)\n$drums: s("bd*4")\n';

test('the first cut moves the part into a const named after it and writes an arrange in its place', () => {
	assert.equal(
		cut(BASS, 0, { op: 'delete', start: 4, bars: 4 }),
		'setcpm(120/4)\nconst bass = note("c2 eb2 g2 c3").s("sawtooth").lpf(600)\n$bass: arrange([4, bass], [4, silence], [24, bass])\n$drums: s("bd*4")\n',
	);
});

test('later edits rewrite only the entries of the arrange', () => {
	const first = cut(BASS, 0, { op: 'delete', start: 4, bars: 4 });
	const moved = cut(first, 0, { op: 'move', start: 8, bars: 24, to: 4 });
	assert.match(moved, /\$bass: arrange\(\[4, bass\], \[24, bass\], \[4, silence\]\)\n/);
	const change = singleEdit(first, moved);
	const args = first.indexOf('arrange(') + 'arrange('.length;
	assert.ok(change.from >= args && change.to <= first.indexOf(')\n$drums'), 'nothing outside the entries changed');
	assert.equal(cut(moved, 0, { op: 'draw', start: 28, bars: 4 }), moved.replace('[24, bass], [4, silence]', '[24, bass], [4, bass]'));
});

test('the arrange plays what the part played, silent in the cut', async () => {
	const { core } = await upstream();
	const part = core.s('bd');
	const arranged = core.arrange([4, part], [4, core.silence], [24, part]);
	const bars = [0, 3, 4, 7, 8, 31].map((bar) => arranged.queryArc(bar, bar + 1).filter((h: { hasOnset: () => boolean }) => h.hasOnset()).length);
	assert.deepEqual(bars, [1, 1, 0, 0, 1, 1]);
});

test('the const name does not hide a name the song or Strudel uses', () => {
	assert.equal(constName('const bass = 1\n$bass: note("c2")', 'bass'), 'bassPart');
	assert.equal(constName('const bass = 1\nconst bassPart = 2\n', '$bass'), 'bassPart2');
	assert.equal(constName('$s: s("bd")', 's'), 'sPart');
	assert.equal(constName('', 'lead synth 2 extra'), 'lead_synth_2');
	assert.equal(constName('', '808'), 'part_808');
	assert.equal(constName('', ''), 'part');
	assert.equal(constName('x.bass(1)', 'bass'), 'bass', 'a method of the same name is no clash');
});

test('an anonymous part takes its name from the comment above, which stays above the part', () => {
	const code = 'setcps(.5)\n// lead\n$: note("c4 e4").s("square")\n';
	assert.equal(cut(code, 0, { op: 'delete', start: 0, bars: 8 }), 'setcps(.5)\nconst lead = note("c4 e4").s("square")\n// lead\n$: arrange([8, silence], [24, lead])\n');
});

test('a stack member moves into a const above the whole statement, with its indent and comments kept', () => {
	const code = 'stack(\n  // kick\n  s("bd*4"),\n  // hats\n  s("hh*8"),\n).room(.3)\n';
	assert.equal(cut(code, 1, { op: 'delete', start: 16, bars: 16 }), 'const hats = s("hh*8")\nstack(\n  // kick\n  s("bd*4"),\n  // hats\n  arrange([16, hats], [16, silence]),\n).room(.3)\n');
	const indented = '\t$bass: note("c2")\n';
	assert.equal(cut(indented, 0, { op: 'delete', start: 0, bars: 16 }), '\tconst bass = note("c2")\n\t$bass: arrange([16, silence], [16, bass])\n');
});

test('a CRLF file gets a CRLF line', () => {
	const code = BASS.replace(/\n/g, '\r\n');
	const after = cut(code, 0, { op: 'delete', start: 4, bars: 4 });
	assert.ok(after.includes('const bass = note("c2 eb2 g2 c3").s("sawtooth").lpf(600)\r\n$bass: arrange('));
	assert.ok(!/[^\r]\n/.test(after), 'no lone LF');
});

test('the mask style writes a mask instead, on the same part', () => {
	assert.equal(cut(BASS, 0, { op: 'delete', start: 4, bars: 4 }, 32, 'mask'), BASS.replace('.lpf(600)', '.lpf(600).mask("<1@4 0@4 1@24>")'));
});

test("a part's arrange is no section list of the song; it gives the song its length", () => {
	const after = cut(BASS, 0, { op: 'delete', start: 4, bars: 4 });
	assert.deepEqual(selectorBounds(after)?.bounds, [4, 8, 32]);
	assert.deepEqual(parseArrangement(after).sections.map((s) => [s.start, s.cycles]), [[0, 4], [4, 4], [8, 24]]);
	assert.equal(expressionOf(chainStatements(after)[0]!).callee.name, 'arrange');
});
