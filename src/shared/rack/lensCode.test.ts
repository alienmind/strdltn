import assert from 'node:assert/strict';
import test from 'node:test';
import { must } from '../must.ts';
import { lensPlan } from './lensCode.ts';
import { readRack } from './read.ts';

const plan = (code: string, chain = 0) => lensPlan(code, must(readRack(code, chain)));

test('the chain is taken apart, a pattern per call', () => {
	const made = must(plan('$a: s("bd*4").lpf(800).rev().iter(4).gain(.5)\n'));
	assert.deepEqual(made.steps, [{ index: 2, card: 'p0' }, { index: 3, card: 'p1' }]);
	assert.match(made.code, /let p__ = s\("bd\*4"\);/);
	assert.match(made.code, /p__ = \(p__\)\.rev\(\);/);
	// Nothing after the last call with a picture is run.
	assert.ok(!made.code.includes('gain'));
});

test('the declarations the part reads come along, the others stay out', () => {
	const song = 'setcpm(30)\nconst up = x => x.add(note(base))\nconst base = 12\nconst other = samples("github:x/y")\n$a: note("c e").superimpose(up)\n';
	const made = must(plan(song));
	assert.match(made.code, /const up[\s\S]*const base = 12/);
	assert.ok(!made.code.includes('samples') && !made.code.includes('setcpm'));
});

test('a slider is its number, a visual and an output are left out', () => {
	const made = must(plan('$a: s("bd")._scope().echo(slider(3, 1, 8, 1).knob(5), slider(.125, 0, 1), .5).superimpose(x => x.pianoroll().midi("a")).rev()\n'));
	assert.match(made.code, /\.echo\(\(3\), \(\.125\), \.5\)/);
	assert.match(made.code, /superimpose\(x => x\);/);
	assert.ok(!/slider|knob|_scope|pianoroll|midi/.test(made.code));
});

test('a part with no picture to draw asks for nothing', () => {
	assert.equal(plan('$a: s("bd").lpf(800)\n'), undefined);
});

test("the pattern a call follows comes along where its picture needs it", () => {
	assert.match(must(plan('$a: s("bd*4").restart("<1 [1 1]>")\n')).code, /controls__\[1\] = \("<1 \[1 1\]>"\)/);
	assert.match(must(plan('$a: xfade(s("bd"), "<0 1>", s("hh"))\n')).code, /controls__\[0\] = \("<0 1>"\)/);
	assert.ok(!must(plan('$a: s("bd*4").rev()\n')).code.includes('controls__['));
});
