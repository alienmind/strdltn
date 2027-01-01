import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLine, addPart, type NewPart, swapSound } from './addPart.ts';
import { readDrumPart, sequenceEdits } from './rack/drums.ts';
import { must } from './must.ts';
import { readRack } from './rack/read.ts';

const added = (song: string, part: NewPart): string => {
	const result = addPart(song, part);
	assert.ok(!('refused' in result), 'refused' in result ? result.refused : '');
	return result.code;
};
const SONG = '// A 4, B 4 = 8 bars\nconst BASS = { Low: "c2*4" }\n$bass: note("<Low@8>".pickRestart(BASS)).s("sine")\n';

test('a plain song gets one line, an empty song too', () => {
	assert.equal(added('setcpm(30)\n\n$kick: s("bd*4")\n', { kind: 'drums', bank: 'RolandTR909' }), 'setcpm(30)\n\n$kick: s("bd*4")\n\n$drums: s("~").bank("RolandTR909")\n');
	assert.equal(added('', { kind: 'melody', sound: 'sawtooth' }), '$melody: note("~").s("sawtooth")\n');
});

test('the sounds Strudel starts with make a drum part too, with no hit yet and no machine to tell it by', () => {
	const code = added('', { kind: 'drums' });
	assert.equal(code, '$drums: s("~")\n');
	assert.ok(must(readDrumPart(code, must(readRack(code, 0), 'the rack')), 'drums').sequence.editable);
});

test('a second part of a kind gets a name of its own', () => {
	assert.match(added('$drums: s("bd")\n', { kind: 'drums' }), /\$drums2: s\("~"\)\n$/);
});

test('a song without labels keeps the sound it had', () => {
	assert.match(added('s("bd*4")\n', { kind: 'melody', sound: 'piano' }), /^\$: s\("bd\*4"\)\n\n\$melody: note\("~"\)\.s\("piano"\)\n$/);
});

test('a song with sections gets a part with one clip over all its bars, which takes steps', () => {
	const code = added(SONG, { kind: 'drums', bank: 'RolandTR808' });
	assert.match(code, /\$drums: s\("<A@8>"\.pickRestart\(\{ A: "~" \}\)\)\.bank\("RolandTR808"\)/);
	const drums = must(readDrumPart(code, must(readRack(code, 1), 'the rack')), 'drums');
	assert.ok(drums.sequence.editable);
	assert.ok('edits' in sequenceEdits(code, 1, 'A', { pad: 'bd' }));
	assert.match(added(SONG, { kind: 'melody', sound: 'gm_acoustic_bass' }), /\$melody: note\("<A@8>"\.pickRestart\(\{ A: "~" \}\)\)\.s\("gm_acoustic_bass"\)/);
});

test('code that does not parse is left alone', () => {
	assert.ok('refused' in addPart('$a: s("bd"', { kind: 'drums' }));
});

test('a line of the Browser goes to the end as a part, and the columns before it stay', () => {
	const result = addLine('$kick: s("bd*4")\n', { text: 's("cp").bank("RolandTR909")', bare: 'cp' });
	assert.deepEqual(result, { code: '$kick: s("bd*4")\n\n$cp: s("cp").bank("RolandTR909")\n', order: [0, undefined] });
});

test('another sound takes the place of the one a part has, of its own kind only', () => {
	const song = '$drums: s("bd*4").bank("RolandTR808")\n$bass: note("c2").s("sine")\n';
	const swapped = (chain: number, part: NewPart) => {
		const result = swapSound(song, chain, part);
		return 'refused' in result ? undefined : result.code;
	};
	assert.match(swapped(0, { kind: 'drums', bank: 'RolandTR909' }) ?? '', /s\("bd\*4"\)\.bank\("RolandTR909"\)/);
	assert.match(swapped(1, { kind: 'melody', sound: 'piano' }) ?? '', /\.s\("piano"\)/);
	assert.equal(swapped(1, { kind: 'drums', bank: 'RolandTR909' }), undefined);
});

test('a part with a firmware brings the line that loads it, once', () => {
	const part: NewPart = { kind: 'melody', sound: 'vibefm1:moog', load: 'https://x.org/moog.wasm' };
	const once = addPart('$kick: s("bd*4")\n', part);
	assert.ok('code' in once);
	assert.match(once.code, /firmware\('https:\/\/x\.org\/moog\.wasm'\)[\s\S]*\.s\("vibefm1:moog"\)/);
	const twice = addPart(once.code, part);
	assert.equal('code' in twice && twice.code.match(/firmware\(/g)?.length, 1);
});
