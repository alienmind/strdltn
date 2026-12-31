import assert from 'node:assert/strict';
import test from 'node:test';
import { parseSong } from './ast.ts';
import { chainStatements, expressionOf } from './chains.ts';
import { clipKinds, readClipSource } from './clip.ts';
import { clipGesture } from './clipEdit.ts';
import { follow, followedText, sharedAt } from './follow.ts';
import { must } from './must.ts';
import { rackBypassEdits, rackValueEdits } from './rack/edits.ts';
import { lensPlan } from './rack/lensCode.ts';
import { readRack } from './rack/read.ts';

const written = (code: string, chain = 0) => followedText(code, follow(parseSong(code), expressionOf(chainStatements(code)[chain])));
const apply = (code: string, result: { edits: { from: number; to: number; insert: string }[] } | { refused: string }) => {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	return [...result.edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
};

const KIT = "const kit=x=>s(x).bank('RolandTR909')\n$kick: kit(\"bd*4\").gain(.29)\n$hats: kit(\"[~ hh]*4\").gain(.1)\n";
const BEND = 'const bend=(f,p,d=.2)=>note(f).penv(p).pdecay(d).attack(.006)\nconst lead = bend("c3 e3", 4).lpf(800)\n$a: lead.gain(.4)\n$b: bend("c2", 7, .3)\n';

test('a helper and a const read as the chain they stand for', () => {
	assert.equal(written(KIT), "s(\"bd*4\").bank('RolandTR909').gain(.29)");
	assert.equal(written(BEND), 'note("c3 e3").penv(4).pdecay(.2).attack(.006).lpf(800).gain(.4)');
	assert.equal(written(BEND, 1), 'note("c2").penv(7).pdecay(.3).attack(.006)');
});

test('what is not one expression, or calls itself, is left as it is', () => {
	for (const code of ['const k=x=>{return s(x)}\n$a: k("bd")\n', 'const k=x=>k(x)\n$a: k("bd")\n', 'const k=(...x)=>s(x)\n$a: k("bd")\n', 'const k=x=>s(x)\n$a: k()\n', 'const k=x=>s(x)\n$a: k(...y)\n']) {
		assert.equal(written(code), code.slice(code.indexOf('$a: ') + 4).trim());
	}
});

test('a name inside a function of its own is not the parameter, and a sum keeps its brackets', () => {
	assert.equal(written('const k=x=>s("bd").off(.1,x=>x.fast(2)).speed(x*2)\n$a: k(1+2)\n'), 's("bd").off(.1,x=>x.fast(2)).speed((1+2)*2)');
	assert.equal(written('const k=x=>s("bd").lfo({x})\n$a: k(3)\n'), 's("bd").lfo({x: 3})');
});

test('drums through a helper are drums, and an edit goes to the string at the call', () => {
	assert.deepEqual(clipKinds(KIT), ['drums', 'drums']);
	const source = must(readClipSource(KIT, 1));
	assert.equal(source.bank, 'RolandTR909');
	assert.equal(source.shared, undefined);
	const literal = must(source.literal);
	assert.equal(KIT.slice(literal.from, literal.to), '[~ hh]*4');
	// A velocity goes after the call of the helper, not into it.
	assert.ok(KIT.slice(0, source.callEnd).endsWith('kit("[~ hh]*4")'));
});

test('a string in a const says how many parts it changes, and makes no clips there', () => {
	const code = 'const beat = s("bd sd")\n$a: beat.gain(.5)\n$b: beat.fast(2)\n';
	assert.deepEqual(readClipSource(code, 0)?.shared, { name: 'beat', parts: 2 });
	assert.ok('refused' in clipGesture(code, 0, { op: 'draw', start: 0, bars: 1 }, 4));
	assert.equal(sharedAt(code, code.indexOf('$a')), undefined);
});

test('a drum part through a helper gets clips at the call', () => {
	const result = clipGesture(KIT, 0, { op: 'delete', start: 1, bars: 1 }, 4);
	assert.ok('code' in result);
	assert.match(result.code, /\$kick: kit\("<Kick ~ Kick@2>"\.pickRestart\(\w+\)\)\.gain/);
	assert.equal(readClipSource(result.code, 0)?.clip, 'Kick');
});

test('the Rack shows the calls of a helper, with where each number is written', () => {
	const rack = must(readRack(BEND, 0));
	assert.deepEqual(rack.pieces.map((p) => p.text), ['note("c3 e3")', 'penv(4)', 'pdecay(.2)', 'attack(.006)', 'lpf(800)', 'gain(.4)']);
	const param = (name: string) => must(rack.cards.flatMap((c) => c.params.map((p) => ({ ...p, card: c.id }))).find((p) => p.name === name));
	assert.deepEqual(param('penv').shared, { name: 'lead', parts: 1 });
	assert.deepEqual(param('attack').shared, { name: 'bend', parts: 2 });
	assert.equal(param('gain').shared, undefined);
	const set = (name: string, value: number) => apply(BEND, rackValueEdits(BEND, 0, [{ card: param(name).card, param: name, value }]));
	assert.match(set('penv', 5), /bend\("c3 e3", 5\)/);
	assert.match(set('attack', 0.1), /attack\(0\.1\)/);
	// A knob the code does not have yet goes into the part.
	const bare = BEND.replace('lead.gain(.4)', 'lead');
	assert.match(apply(bare, rackValueEdits(bare, 0, [{ card: param('attack').card, param: 'release', value: 0.5 }])), /\$a: lead\.release\(0\.5\)\n/);
	// A comment in the helper would switch the call off in every part.
	assert.ok('refused' in rackBypassEdits(BEND, 0, param('attack').card));
});

test('a number made from a parameter is shown, not turned', () => {
	const code = 'const cut=x=>s("breaks165").speed(137/x)\n$a: cut(165)\n';
	const speed = must(must(readRack(code, 0)).cards.flatMap((c) => c.params).find((p) => p.name.startsWith('speed')));
	assert.equal(speed.kind, 'modulated');
	assert.equal(speed.text, '137/165');
});

test('the picture of a pattern call in a helper runs the part written out', () => {
	const code = 'const cut=x=>s("bd*4").iter(x).gain(.2)\n$a: cut(4).rev()\n';
	const made = must(lensPlan(code, must(readRack(code, 0))));
	assert.deepEqual(made.steps.map((s) => s.index), [1, 3]);
	assert.match(made.code, /p__ = \(p__\)\.iter\(4\);/);
});
