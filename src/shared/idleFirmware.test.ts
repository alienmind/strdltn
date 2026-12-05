import assert from 'node:assert/strict';
import test from 'node:test';
import { idleFirmware } from './idleFirmware.ts';
import { must } from './must.ts';

const SONG = [
	'$bass: note("c2").s("vibefm1:obervave").orbit(2)',
	'_$pad: note("c3").s("vibefm1:obervave").orbit(5)',
	'$stab: note("e3").s("fm1:S1Vave").orbit(4)',
	'$drums: s("bd*4")',
].join('\n');

test('a firmware part without a copy is idle, with the reason the code gives', () => {
	const idle = idleFirmware(SONG, 'song.strudel', [0]);
	assert.deepEqual(
		idle.map((p) => [p.chain, p.id, p.part, p.why]),
		[
			[1, 'obervave', 'pad', 'muted'],
			[2, 's1vave', 'stab', 'not active'],
		],
	);
	assert.equal(must(idle[0], 'idle[0]').song, 'song.strudel');
});

test('a solo on another part makes the rest soloed out; the soloed part is only not active', () => {
	const soloed = SONG.replace('$stab', 'S$stab');
	assert.deepEqual(
		idleFirmware(soloed, 's', []).map((p) => p.why),
		['soloed out', 'muted', 'not active'],
	);
});

test('every firmware part running: none idle; a song that does not parse: none', () => {
	assert.deepEqual(idleFirmware(SONG, 's', [0, 1, 2]), []);
	assert.deepEqual(idleFirmware('$a: note("c".s("vibefm1:x")', 's', []), []);
});
