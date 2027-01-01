import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import type { Edits } from './chains.ts';
import { KNOB_SNIPPET, snippetPlace } from './knob.ts';
import { readRack } from './rack/read.ts';
import { rackBypassEdits, rackValueEdits } from './rack/edits.ts';
import { parseSnippet } from './snippet.ts';
import { callEdits, declaredFunctions, declareEdits, functionSignatures, READY_FUNCTIONS, readyFunctions, removeEdits, SONG_FUNCTIONS } from './songFunctions.ts';

const snippet = (path: string) => {
	const { title, code, fields } = parseSnippet(path, readFileSync(`content/snippets/function/${path}`, 'utf8'));
	return { label: title, code, fields };
};
const files = readdirSync('content/snippets/function').map(snippet);
const ready = files.flatMap(readyFunctions);
const readyOne = (name: string) => {
	const found = ready.find((one) => one.name === name);
	assert.ok(found, name);
	return found;
};

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
}
const refusal = (result: Edits) => ('refused' in result ? result.refused : undefined);

const SONG = `// @title Test
// @param density 0..2 = 1.5: how many steps are open
// @param seed 0..99 step 1 = 45
register('trancegate', (density, seed, length, x) => {
  return x.clip(density)
})
register('spare', (pat) => pat.rev())
$pad: note("c3").trancegate(1, 2, 3)
$bass: note("c2").s("sawtooth")
`;

test('the functions of a song: arguments, ranges and who calls them', () => {
	const [gate, spare] = declaredFunctions(SONG);
	assert.deepEqual(gate?.args.map(({ name, range }) => [name, range]), [
		['density', { min: 0, max: 2, def: 1.5 }],
		['seed', { min: 0, max: 99, def: 45, step: 1 }],
		['length', undefined],
	]);
	assert.deepEqual([gate?.users, spare?.users, spare?.args], [['pad'], [], []]);
	assert.ok(SONG.slice(gate?.from).startsWith('// @param density'));
	assert.deepEqual(declaredFunctions('register('), [], 'half typed');
	assert.deepEqual(declaredFunctions(`${KNOB_SNIPPET}$: s("bd")`), [], 'a line of ours for MIDI is no device');
});

test('another function that calls it is a user, and a call that is switched off too', () => {
	const code = `register(['a', 'aa'], (x, pat) => pat.gain(x))\nregister('b', (pat) => pat.aa(1))\n$kick: s("bd").b()`;
	assert.deepEqual(declaredFunctions(code).map(({ name, users }) => [name, users]), [['a', ['b()']], ['b', ['kick']]]);
	const id = readRack(code, 0)?.cards.find((card) => card.kind === 'b')?.id ?? '';
	assert.deepEqual(declaredFunctions(apply(code, rackBypassEdits(code, 0, id)))[1]?.users, ['kick']);
});

test('a definition goes before the parts, after the header and the definitions there are', () => {
	const empty = apply('', declareEdits('', readyOne('acid')));
	assert.deepEqual(declaredFunctions(empty).map(({ name, users }) => [name, users]), [['acid', []]]);
	const code = '// @title Song\nsetcpm(30)\n$lead: note("c3")\n';
	const one = apply(code, declareEdits(code, readyOne('trancegate')));
	assert.ok(one.startsWith('// @title Song\n// @param density 0..2 = 1.5: how many steps are open\n'));
	const two = apply(one, declareEdits(one, readyOne('acid')));
	assert.deepEqual(declaredFunctions(two).map(({ name }) => name), ['trancegate', 'acid']);
	assert.ok(two.indexOf("register('acid'") < two.indexOf('$lead'));
	assert.match(refusal(declareEdits(two, readyOne('acid'))) ?? '', /in the song already/);
	assert.ok(one.slice(snippetPlace(one)).startsWith('// @param'), 'a line put at the top does not part a range from its function');
});

test('a part takes a function with its definition, or only the call', () => {
	const code = '$lead: note("c3").gain(.5)\n';
	const once = apply(code, callEdits(code, 0, 'trancegate', ready));
	assert.match(once, /\$lead: note\("c3"\)\.gain\(\.5\)\.trancegate\(1\.5, 45, 1\)\n$/);
	const song = apply(SONG, callEdits(SONG, 1, 'spare', ready));
	assert.match(song, /s\("sawtooth"\)\.spare\(\)/);
	assert.equal(song.length, SONG.length + '.spare()'.length);
	assert.ok(refusal(callEdits(code, 0, 'nothing', ready)));
	assert.ok(refusal(callEdits(code, -1, 'acid', ready)));
});

test('a function a part calls stays; one nobody calls goes with its ranges', () => {
	assert.equal(refusal(removeEdits(SONG, 'trancegate')), 'pad uses trancegate(): take it out there first');
	assert.ok(!apply(SONG, removeEdits(SONG, 'spare')).includes('spare'));
	const code = '$a: s("bd")\n';
	assert.equal(apply(apply(code, declareEdits(code, readyOne('wobble'))), removeEdits(apply(code, declareEdits(code, readyOne('wobble'))), 'wobble')), code);
});

test('a library function brings the constants it needs, and not over those of the song', () => {
	const [found, ...more] = readyFunctions({ label: 'Mine', code: 'const A = 2\nconst B = A * 2\nconst C = 1\nregister("mine", (pat) => pat.gain(B))\n$: s("bd").mine()' });
	assert.equal(more.length, 0);
	assert.equal(found?.text, 'const A = 2\nconst B = A * 2\nregister("mine", (pat) => pat.gain(B))\n');
	assert.match(refusal(declareEdits('const A = 1\n$: s("bd")', found ?? readyOne('acid'))) ?? '', /an? A of its own/);
});

test('the card of a function names its knobs, and the + lists the song\'s own first', () => {
	const signatures = [...functionSignatures(declaredFunctions(SONG), SONG_FUNCTIONS), ...functionSignatures(ready.filter(({ name }) => name !== 'trancegate'), READY_FUNCTIONS)];
	const rack = readRack(SONG, 0, signatures);
	const card = rack?.cards.find(({ kind }) => kind === 'trancegate');
	assert.deepEqual(card?.params.map(({ label, kind, min, max, step }) => [label, kind, min, max, step]), [
		['density', 'literal', 0, 2, undefined],
		['seed', 'literal', 0, 99, 1],
		['length', 'literal', 0, 6, undefined],
	]);
	assert.deepEqual(rack?.addable.slice(0, 3).map(({ kind, group }) => [kind, group]), [
		['trancegate()', 'Functions of this song'],
		['spare()', 'Functions of this song'],
		['acid()', 'Ready-made functions'],
	]);
	assert.match(apply(SONG, rackValueEdits(SONG, 0, [{ card: card?.id ?? '', param: card?.params[1]?.name ?? '', value: 7 }], signatures)), /trancegate\(1, 7, 3\)/);
});

/** What upstream names: the functions of its reference, and the controls it has beside them. */
const CORE = ['controls', 'pattern', 'signal'].map((file) => readFileSync(`node_modules/@strudel/core/${file}.mjs`, 'utf8')).join('\n');

test('every ready-made function has a name of its own and a range for each argument', () => {
	assert.ok(ready.length >= 10);
	for (const { name, args } of ready) {
		assert.ok(!new RegExp(`['"\\[ .]${name}['"\\], ]`).test(CORE.replace(/^\s*(\*|\/\/).*$/gm, '')), `${name} is a function of Strudel`);
		for (const arg of args) assert.ok(arg.range && arg.range.def >= arg.range.min && arg.range.def <= arg.range.max, `${name}: ${arg.name}`);
	}
});
