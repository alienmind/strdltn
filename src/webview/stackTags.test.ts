import assert from 'node:assert/strict';
import test from 'node:test';
import type { BarActivity } from '../shared/arrangement.ts';
import { upstream } from '../test/upstream.ts';
import { activities, countBar, memberCounts, memberOf, tagStacks } from './stackTags.ts';

test('a wrapped stack marks each member, the outermost place last, and plays the same notes', async () => {
	const { core } = await upstream();
	const scope: Record<string, unknown> = { stack: core.stack };
	tagStacks(scope, (v) => core.reify(v));
	const stack = scope.stack as (...members: unknown[]) => { queryArc: (a: number, b: number) => { value: unknown }[] };
	const song = stack(core.s('bd'), stack(core.s('hh'), core.s('cp')));
	const places = song.queryArc(0, 1).map((hap) => [(hap.value as { s: string }).s, memberOf(hap.value)]);
	assert.deepEqual(places, [
		['bd', 0],
		['hh', 1],
		['cp', 1],
	]);
	assert.equal(core.stack(core.s('bd'), core.s('hh')).queryArc(0, 1).length, song.queryArc(0, 1).length - 1);
	tagStacks(scope, (v) => core.reify(v));
	assert.equal(scope.stack, stack, 'wrapped once');
});

test('a bar of a stack part counts for the part and for each member', () => {
	const hap = (s: string, place: number, begin: number) => ({ hasOnset: () => true, value: { s, strdltnStack: [place] }, whole: { begin } });
	const out = new Map<string, BarActivity[]>([
		['', []],
		['/0', []],
		['/1', []],
	]);
	countBar([hap('bd', 0, 2), hap('hh', 1, 2.5), hap('bd', 0, 2.5)], 2, '', 2, out, () => undefined);
	assert.deepEqual(
		activities(out, new Set()).map((a) => [a.chain, a.bars[0]?.count ?? 0]),
		[
			['', 3],
			['/0', 2],
			['/1', 1],
		],
	);
	assert.deepEqual([...memberCounts('stack(s("bd"), s("hh"), s("cp")).room(.2)\n')], [['', 3]]);
});
