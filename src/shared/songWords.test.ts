import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type KnownWords, soundUses, unknownWords } from './songWords.ts';

const functions = ['note', 's', 'stack', 'slider', 'gain', 'lpf', 'pickRestart', 'bank', 'fast'];
const sounds = ['bd', 'hh', 'sawtooth', 'RolandTR909_cp', 'vibefm1'];
const known: KnownWords = { name: (name) => functions.includes(name) || name in globalThis, method: (name) => functions.includes(name), sound: (name) => sounds.includes(name), names: functions, methods: functions, sounds };
const said = (code: string) => unknownWords(code, known).map(({ from, to, message }) => [code.slice(from, to), message]);

test('correct code has no mark', () => {
	assert.deepEqual(said('const KIT = { a: "bd*4", b: "hh(3,8) ~ [bd:2 hh?]" }\nconst f = (x, { y }) => x.fast(y)\n$a: s("<a b>".pickRestart(KIT)).gain(slider(.5))\n$b: f(note("c"), Math.max(1, 2)).s("vibefm1:abc")\nfor (const i of [1]) console.log(i)'), []);
	assert.deepEqual(said('$a: s("bd cp").bank("RolandTR909")'), []);
});

test('an unknown function, method and sound, with what was meant', () => {
	assert.deepEqual(said('$a: noet("c").gian(1)'), [['noet', 'noet is not a function of Strudel or a name in this song. Did you mean note?']]);
	assert.deepEqual(said('$a: note("c").gian(1)'), [['gian', '.gian() is not a function of Strudel. Did you mean gain?']]);
	assert.deepEqual(said('$a: s("bd sawtoth:2")'), [['sawtoth:2', 'No sound is called sawtoth. Did you mean sawtooth?']]);
	assert.deepEqual(said('const KICK = 1\n$a: s("bd").gain(KCIK)').map(([word]) => word), ['KCIK']);
});

test('what cannot be known for sure is left alone', () => {
	assert.deepEqual(said('const kit = { hit: () => 1 }\nkit.hit()\n$a: s("cp").bank(kit.name)\nosc(1).kaleid(2)').map(([word]) => word), ['osc']);
	assert.deepEqual(said('$a: s("bd"'), []);
});

test('the sounds of a song, also through its constants and clips', () => {
	assert.deepEqual(soundUses('const A = { x: "bd vox:3" }\nconst P = "hh*8"\n$a: s("<x@4 ~>".pickRestart(A))\n$b: sound(P)\n$c: "cp".fast(2).s()').map(({ name }) => name), ['bd', 'vox', 'hh', 'cp']);
});
