import assert from 'node:assert/strict';
import { test } from 'node:test';
import { insertPlan } from './newPart.ts';

const SONG = '// @title Mine\nsetcpm(120/4)\n\n$drums: s("bd*4")\n  .gain(.8)\n';
const COWBELL = { text: 's("cowbell")', bare: 'cowbell' };
const after = (code: string, at: number, what: { text: string; bare?: string; covered?: boolean }, to = at) => {
	const { edits, part } = insertPlan(code, at, to, what);
	const text = [...edits].sort((a, b) => b.from - a.from).reduce((out, edit) => out.slice(0, edit.from) + edit.insert + out.slice(edit.to), code);
	return { text, part };
};

test('a sound on the title or behind a line is a part at the end', () => {
	const made = `${SONG}\n$cowbell: s("cowbell")\n`;
	for (const at of [0, 5, SONG.indexOf('\n$drums') - 1, SONG.length - 1]) assert.deepEqual(after(SONG, at, COWBELL), { text: made, part: '$cowbell' });
});

test('on an empty line it is a part in that place', () => {
	const at = SONG.indexOf('\n\n') + 1;
	assert.equal(after(SONG, at, COWBELL).text, SONG.replace('\n\n', '\n$cowbell: s("cowbell")\n'));
	assert.equal(after('', 0, COWBELL).text, '$cowbell: s("cowbell")');
});

test('a second one gets another name', () => {
	assert.equal(after(`${SONG}$cowbell: s("cowbell")`, 0, COWBELL).part, '$cowbell2');
});

test('inside a part it is typed at the cursor', () => {
	const code = '$a: stack()\n';
	assert.deepEqual(after(code, 10, COWBELL), { text: '$a: stack(s("cowbell"))\n', part: undefined });
	assert.equal(after(SONG, SONG.indexOf('bd*4'), COWBELL).text, SONG.replace('bd', 'cowbellbd'));
});

test('inside a part but behind a finished call it is a part at the end, not a broken chain', () => {
	const made = { text: `${SONG}\n$cowbell: s("cowbell")\n`, part: '$cowbell' };
	for (const at of [SONG.indexOf('\n  .gain'), SONG.indexOf('gain'), SONG.indexOf('.8') + 1]) assert.deepEqual(after(SONG, at, COWBELL), made);
	assert.equal(after('$a: stack(s("hh"), )\n', 19, COWBELL).text, '$a: stack(s("hh"), s("cowbell"))\n');
});

test('a song without labels keeps playing beside the new part', () => {
	assert.equal(after('// @title A\ns("bd*4")\n', 0, COWBELL).text, '// @title A\n$: s("bd*4")\n\n$cowbell: s("cowbell")\n');
});

test('an effect, a name and a selection stay at the cursor', () => {
	assert.equal(after(SONG, 0, { text: '.lpf(300)' }).text, `.lpf(300)${SONG}`);
	assert.equal(after(SONG, 0, { text: 'cowbell' }).text, `cowbell${SONG}`);
	assert.equal(after('$a: x', 4, COWBELL, 5).text, '$a: s("cowbell")');
});

test('a snippet with its label never lands inside a line', () => {
	const hats = { text: '$hats: s("hh*8")\n' };
	assert.deepEqual(after(SONG, 3, hats), { text: `${SONG}\n$hats: s("hh*8")\n`, part: undefined });
	assert.equal(after(SONG, SONG.indexOf('*4") '), hats).text.endsWith('$hats: s("hh*8")\n'), true);
});

test('in code that does not parse only a comment counts as outside', () => {
	const broken = '// @title A\n$a: s("bd"\n';
	assert.equal(after(broken, 0, COWBELL).part, '$cowbell');
	assert.equal(after(broken, broken.length - 1, COWBELL).part, undefined);
});

test('behind the Clips view a sound is a new part wherever the cursor is, also inside a string', () => {
	const made = { text: `${SONG}\n$cowbell: s("cowbell")\n`, part: '$cowbell' };
	for (const at of [0, SONG.indexOf('bd*4'), SONG.length]) assert.deepEqual(after(SONG, at, { ...COWBELL, covered: true }), made);
	assert.deepEqual(after(SONG, 3, { ...COWBELL, covered: true }, 20), made);
	assert.equal(after(SONG, 0, { text: '.lpf(300)', covered: true }).text, `.lpf(300)${SONG}`);
});
