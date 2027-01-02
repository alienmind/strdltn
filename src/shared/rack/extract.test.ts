// Devices of a part made into a function of the song and put back. "The same" is what upstream plays: every note's start,
// end and controls, of the song before and of the song after.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { upstream, upstreamSong } from '../../test/upstream.ts';
import { type Edits, readChains } from '../chains.ts';
import { callEdits, declaredFunctions, functionSignatures, SONG_FUNCTIONS } from '../songFunctions.ts';
import { shareEdits, type ShareForm, shareForm, type ShareRequest } from './extract.ts';
import { nameRefusal } from './functionName.ts';
import { putBackEdits } from './putBack.ts';
import { readRack } from './read.ts';
import type { Signature } from './types.ts';

const sigs = (code: string): Signature[] => functionSignatures(declaredFunctions(code), SONG_FUNCTIONS);

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
}
const refusal = (result: Edits | ShareForm | { refused: string }) => ('refused' in result ? result.refused : undefined);

function form(code: string, chain = 0): ShareForm {
	const found = shareForm(code, chain, sigs(code));
	assert.ok(!('refused' in found), 'refused' in found ? found.refused : '');
	return found;
}

/** The calls `first` to `last` by name as a function `mine`, with the numbers of `args` (by their label) as arguments. */
function ask(code: string, first: string, last: string, args: string[], chain = 0): ShareRequest {
	const { calls } = form(code, chain);
	const at = (name: string) => calls.findIndex((call) => call.text.startsWith(`.${name}(`));
	const picked = calls.flatMap((call, c) => call.numbers.flatMap((number, n) => (args.includes(number.label) ? [{ call: c, number: n, name: number.name }] : [])));
	assert.equal(picked.length, args.length, `${args} in ${calls.flatMap((call) => call.numbers.map((number) => number.label))}`);
	return { first: at(first), last: at(last), texts: calls.slice(at(first), at(last) + 1).map((call) => call.text), name: 'mine', args: picked };
}
const share = (code: string, first: string, last: string, args: string[] = [], chain = 0) => shareEdits(code, chain, ask(code, first, last, args, chain), sigs(code));

async function samePlay(before: string, after: string): Promise<void> {
	const [one, two] = [await upstreamSong(before, 6), await upstreamSong(after, 6)];
	assert.equal(one.error, undefined, before);
	assert.equal(two.error, undefined, after);
	assert.ok(one.parts.some((part) => part.haps.length), 'it plays something');
	const sorted = ({ parts }: typeof one) => parts.map(({ chain, haps }) => ({ chain, haps: haps.map((hap) => JSON.stringify([hap.begin.toFixed(6), hap.end.toFixed(6), hap.value])).sort() }));
	assert.deepEqual(sorted(two), sorted(one), after);
}

const SONG = `// @title Test
// @color coral
$bass: note("c2 <eb2 g2>").s("sawtooth")
  .lpf(800).lpq(4)
  .room(.3)
  .gain(.8).orbit(2)
$hats: s("hh*8")
`;

test('devices become a function over the parts, and the part calls it', async () => {
	const code = apply(SONG, share(SONG, 'lpf', 'room', ['Freq of lpf', 'Mix of room']));
	assert.equal(
		code,
		`// @title Test
// @param freq 20..20000 step 1 = 800: Freq of lpf
// @param mix 0..1 = 0.3: Mix of room
register('mine', (freq, mix, pat) => pat.lpf(freq).lpq(4)
  .room(mix))
// @color coral
$bass: note("c2 <eb2 g2>").s("sawtooth")
  .mine(800, .3)
  .gain(.8).orbit(2)
$hats: s("hh*8")
`,
	);
	const [mine] = declaredFunctions(code);
	assert.deepEqual(mine?.args.map(({ name, range }) => [name, range]), [['freq', { min: 20, max: 20000, def: 800, step: 1 }], ['mix', { min: 0, max: 1, def: 0.3 }]]);
	assert.equal(mine?.users[0], 'bass');
	const model = readChains(code);
	assert.equal('error' in model ? '' : model.chains[0]?.colorName, 'coral');
	await samePlay(SONG, code);
	assert.match(apply(code, callEdits(code, 1, 'mine', [])), /\$hats: s\("hh\*8"\)\.mine\(800, \.3\)/, 'another part can take it as it is');
});

/** A part, its calls from and to, and the numbers that become arguments. */
const SAME: [string, string, string, string[]][] = [
	['note("c3 [e3 g3]*2").s("saw").lpf("<200 800>").lpenv(4).delay(.4).delaytime(.25)', 's', 'delaytime', ['Env of lpenv', 'Time of delaytime']],
	['note("c3/3").s("saw").lpf(slider(800, 20, 2000)).room(.2)', 'lpf', 'room', []],
	['note("c3/3").s("saw").lpf(slider(800, 20, 2000)).resonance(slider(4, 0, 30)).room(.2)', 'lpf', 'room', ['Mix of room']],
	['s("bd hh sd hh").fast(2).lpf(CUT).speed(-1)', 'fast', 'speed', ['Factor of fast', 'Speed of speed']],
	['s("hh*8").off(1/8, x => x.gain(.3)).degradeBy(.3).jux(rev).late(.1)', 'off', 'late', ['Time of off', 'Amount of degradeBy', 'Time of late']],
	['note("c3*4").lpf(sine.range(200, 2000).slow(4)).pan(rand).ply(2)', 'lpf', 'ply', ['Factor of ply']],
	['note("c3*4").lpf(sine.slow(4).range(200, 800)/*lfo 500*/).gain("1 .5")/* .room(.3) */.hpf(100)', 'lpf', 'hpf', ['Freq of hpf']],
	['note("c3*4").s("saw") // the sound\n  .lpf(300) // dark\n  .penv(-12)', 'lpf', 'penv', ['Semitones of penv']],
	['note("c3 e3").speed("2").velocity(TWO).crush(4)', 'speed', 'crush', ['Speed of speed']],
	['s("bd*4").acidish(3).coarse(4)', 'acidish', 'coarse', ['x of acidish']],
	['note("0 2 4").scale("C:minor").add(note(12)).struct("x ~ x x")', 'scale', 'struct', []],
	['s("bd*2").euclid(3, 8).iter(4).swingBy(1/6, 4).sometimesBy(.5, x => x.speed(2))', 'euclid', 'sometimesBy', ['Pulses of euclid', 'Amount of swingBy', 'Amount of sometimesBy']],
];

test('upstream: the song plays the same with the function, and again when it is put back', async () => {
	for (const [part, first, last, args] of SAME) {
		const code = `const CUT = slider(900, 20, 2000)\nconst TWO = .5\nregister('acidish', (x, pat) => pat.lpenv(x))\n$one: ${part}\n`;
		const shared = apply(code, share(code, first, last, args));
		assert.match(shared, /register\('mine'/);
		await samePlay(code, shared);
		const card = readRack(shared, 0, sigs(shared))?.cards.find((one) => one.kind === 'mine');
		const back = apply(shared, putBackEdits(shared, 0, card?.id ?? '', sigs(shared)));
		assert.equal(back.slice(back.indexOf('$one')), code.slice(code.indexOf('$one')));
	}
});

test('a slider stays in the part as an argument, also when it was not asked for', () => {
	const code = '$a: s("bd").lpf(slider(800, 20, 2000)).room(.2)';
	assert.match(apply(code, share(code, 'lpf', 'room')), /register\('mine', \(freq, pat\) => pat\.lpf\(freq\)\.room\(\.2\)\)\n\$a: s\("bd"\)\.mine\(slider\(800, 20, 2000\)\)/);
	assert.equal(form(code).calls[0]?.numbers[0]?.slider, true);
});

test('what would play differently, or is read in the part, stays there', () => {
	const why = (part: string, name: string) => form(`let now = 2\nconst CUT = slider(1, 0, 2)\n$a: ${part}`).calls.find((call) => call.text.startsWith(`.${name}(`))?.refused ?? '';
	assert.match(why('s("bd").note("c")', 'note'), /is what the part plays/);
	assert.match(why('s("bd").orbit(2)', 'orbit'), /in the mixer/);
	assert.match(why('s("bd").midi("x")', 'midi'), /sends the part out/);
	assert.match(why('s("bd")._scope()', '_scope'), /draws the part/);
	assert.match(why('note("c").s("vibefm1:lead")', 's'), /firmware/);
	assert.match(why('s("bd").gain(slider(1, 0, 2))', 'gain'), /the fader/);
	assert.match(why('s("bd").lpf(sine.range(200, slider(800, 1, 900)))', 'lpf'), /slider inside a longer/);
	assert.match(why('s("bd").lpf(CUT.mul(200))', 'lpf'), /slider inside a longer/);
	assert.match(why('s("bd").fast(now)', 'fast'), /set again \(let\)/);
	assert.match(why('s("bd").lpf(arrange([4, saw.range(0, 1)])/*auto CUT*/)', 'lpf'), /recorded curve/);
	assert.match(why('s("bd hh").lpf(300).pace(4)', 'lpf'), /counts the steps/);
	assert.equal(why('s("bd hh").pace(4).lpf(300)', 'lpf'), '');
	const code = '$a: s("bd").lpf(300).orbit(2).room(.2)';
	assert.match(refusal(share(code, 'lpf', 'room')) ?? '', /\.orbit\(\)/);
	assert.match(refusal(shareForm('const dark = s("saw").lpf(300)\n$a: dark', 0)) ?? '', /no devices of its own/);
});

test('upstream: a function with a slider for an argument gives back a pattern without its steps, which pace() counts', async () => {
	const { core } = await upstream();
	core.register('stepsjoin', (_x: unknown, pat: unknown) => pat);
	assert.ok(core.sequence(1, 2)._steps !== undefined);
	assert.equal(core.sequence(1, 2).stepsjoin(core.ref(() => 1))._steps, undefined);
});

test('names: those of Strudel, of the song and of JavaScript are not taken', async () => {
	const code = 'const dark = 1\nregister(["a1", "a2"], (pat) => pat)\n$a: s("bd").lpf(300).room(sine)';
	for (const name of ['lpf', 'fast', 'cutoff', 'collect', 'sine', 'dark', 'a2', 'delete', 'two words', '1st', "a'b", '', 'toString']) assert.ok(nameRefusal(code, name, []), name);
	assert.equal(nameRefusal(code, 'warm', []), undefined);
	const named = (name: string) => shareEdits(code, 0, { ...ask(code, 'lpf', 'room', ['Freq of lpf']), args: [{ call: 0, number: 0, name }] });
	assert.match(refusal(named('sine')) ?? '', /use sine already/);
	assert.match(refusal(named('new')) ?? '', /cannot be the name/);
	assert.match(apply(code, named('pat')), /\(pat, x\) => x\.lpf\(pat\)/);
	assert.deepEqual(form('$a: s("bd").lpf(300).hpf(100)').calls.flatMap((call) => call.numbers.map((number) => number.name)), ['freq', 'hpfFreq']);
	// Every method upstream gives a pattern.
	const { reference } = (await import('@strudel/reference' as string)) as { reference: { docs: { name?: string; synonyms?: string[] }[] } };
	const docs = reference.docs.flatMap(({ name, synonyms }) => (name ? [{ name, ...(synonyms ? { synonyms } : {}) }] : []));
	const { core } = await upstream();
	const methods = Object.getOwnPropertyNames(core.Pattern.prototype).filter((name) => !name.startsWith('_') && !/test$|join$/.test(name));
	assert.ok(methods.length > 300);
	assert.deepEqual(methods.filter((name) => !nameRefusal('', name, docs)), []);
});

test('a form that is old is refused', () => {
	const code = '$a: s("bd").lpf(300).room(.2)';
	const request = ask(code, 'lpf', 'room', ['Freq of lpf']);
	assert.match(refusal(shareEdits(code.replace('300', '400'), 0, request)) ?? '', /changed meanwhile/);
	assert.match(refusal(shareEdits(code, 0, { ...request, args: [{ call: 5, number: 0, name: 'a' }] })) ?? '', /changed meanwhile/);
	assert.match(refusal(shareEdits(code, 0, { ...request, first: 2, last: 1 })) ?? '', /at least one/);
	assert.match(refusal(shareForm(code, 3)) ?? '', /No such part/);
});

test('what cannot be put back is said', () => {
	const back = (fn: string, call: string) => {
		const code = `register('f', ${fn})\n$a: s("bd").f(${call})`;
		const card = readRack(code, 0, sigs(code))?.cards.find((one) => one.kind === 'f');
		return putBackEdits(code, 0, card?.id ?? '', sigs(code));
	};
	assert.match(refusal(back('(x, pat) => { x = x * 2; return pat.gain(x) }', '1')) ?? '', /more than one chain/);
	assert.match(refusal(back('(x, pat) => pat.stack(pat.fast(x))', '1')) ?? '', /more than once/);
	assert.match(refusal(back('(x, pat) => stack(pat).fast(x)', '1')) ?? '', /more than once/);
	assert.match(refusal(back('(x, pat) => pat.gain(x)', '"<1 2>"')) ?? '', /is a pattern/);
	assert.match(refusal(back('(x, pat) => pat.gain(x).pan(x)', 'slider(1, 0, 2)')) ?? '', /used 2 times/);
	assert.match(refusal(back('(x, pat) => pat.gain(x * 2)', 'slider(1, 0, 2)')) ?? '', /longer expression/);
	const plain = `register('f', (x, pat) => pat.lpf(100).lpenv(x * 9))\n$a: s("bd").f(-.5)`;
	assert.match(apply(plain, putBackEdits(plain, 0, 'o0', sigs(plain))), /\$a: s\("bd"\)\.lpf\(100\)\.lpenv\(\(-\.5\) \* 9\)$/);
});
