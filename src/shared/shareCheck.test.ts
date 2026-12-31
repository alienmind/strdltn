import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Instead, shareCheck, withInstead } from './shareCheck.ts';

const SONG = `const VOX = { Hook: "<choir:2 ~>" }
$kick: s("mykick*4").gain(.8)
$vox: s("<Hook@4 ~@4>".pickRestart(VOX))
$pad: note("c e g").s("pad")
$fm: note("c").s("vibefm1:bells")
$out: note("c").midi("Synth")
`;
const own = ['choir', 'mykick', 'pad'];
const rows = () => shareCheck(SONG, own);

test('every sound that does not travel, the parts that play it and what to start with', () => {
	assert.deepEqual(rows().map(({ name, kind, uses, instead }) => [name, kind, uses.map(({ parts, line }) => `${parts.join()}:${line}`).join(), instead]), [
		['choir', 'sample', 'vox:1', 'keep'],
		['mykick', 'sample', 'kick:2', 'keep'],
		['pad', 'sample', 'pad:4', { sound: 'sawtooth' }],
		['vibefm1', 'firmware', 'fm:5', { sound: 'sawtooth' }],
		['MIDI', 'MIDI out', 'out:6', 'keep'],
	]);
	assert.deepEqual(shareCheck('$a: s("kick_deep*4")', ['kick_deep'])[0]!.instead, { sound: 'RolandTR909_bd' });
});

test('the copy has the other sounds, with a comment for each, and the song stays', () => {
	const choices: Record<string, Instead> = { choir: 'mute', mykick: { sound: 'bd' }, vibefm1: { sound: 'supersaw' } };
	const copy = withInstead(SONG, rows(), ({ name }) => choices[name] ?? 'keep');
	assert.equal(copy, `// strdltn: choir is not in the link, its part is muted
// strdltn: mykick -> bd
// strdltn: vibefm1 -> supersaw
${SONG.replace('mykick*4', 'bd*4').replace('$vox:', '_$vox:').replace('vibefm1:bells', 'supersaw')}`);
	assert.equal(withInstead(SONG, rows(), () => 'keep'), SONG);
});

test('a computed name offers no other sound, and a name that is no sound is not written', () => {
	const [row] = shareCheck('$a: s(hit("choir"))', ['choir']);
	assert.equal(row!.written, false);
	assert.equal(row!.uses[0]!.line, 1);
	assert.equal(withInstead(SONG, rows(), () => ({ sound: '") bad(' })), SONG);
});

test('code that does not parse still says what is missing', () => {
	assert.deepEqual(shareCheck('$a: s("choir"', ['choir']).map(({ name }) => name), ['choir']);
});
