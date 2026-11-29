import assert from 'node:assert/strict';
import test from 'node:test';
import { round, upstreamEvents } from '../test/upstream.ts';
import { bjorklund, euclid, findEuclid } from './euclid.ts';
import { events, euclidHits, parseMini, period } from './mini.ts';

function ours(text: string, cycles = 1): string[] {
	const node = parseMini(text);
	if ('error' in node) throw new Error(node.error);
	const out: string[] = [];
	for (let c = 0; c < cycles; c++) for (const e of events(node, c)) out.push(`${round(c + e.begin)}-${round(c + e.end)}:${e.value}`);
	return out.sort();
}

const SAME_AS_UPSTREAM: [string, number][] = [
	['c3 e3 g3 b3', 1],
	['c3 ~ e3 g3', 1],
	['c3@2 ~ e3', 1],
	['c3 _ _ e3', 1],
	['[c3,e3] g3', 1],
	['c3 [e3 g3]', 1],
	['<c3 e3 g3>', 3],
	['<[c3 e3] [g3,b3]>', 2],
	['a <b c>', 2],
	['<a <b c>>', 4],
	['<a b>*2', 2],
	['[a <b c>]*2', 2],
	['bd*4, ~ sd ~ sd, [~ hh]*4', 1],
	['bd(3,8)', 1],
	['bd(3,8,2)', 1],
	['bd(5,16,3) sd', 1],
	['bd:3 sd!2 ~', 1],
	['bd! sd', 1],
	['a . b c', 1],
	['- a -1 0.5', 1],
	['<a!2 b>', 3],
	['<a b, c d e>', 6],
	['[a b]!2 c@3', 1],
];

test('reads the mini-notation as upstream plays it', async () => {
	for (const [text, cycles] of SAME_AS_UPSTREAM) assert.deepEqual(ours(text, cycles), await upstreamEvents(text, cycles), text);
});

test('upstream Euclid is Bjorklund turned right, for every k <= n <= 32', async () => {
	for (let n = 1; n <= 32; n++) {
		for (let k = 0; k <= n; k++) {
			const r = (k * 3) % n;
			const text = `x(${k},${n},${r})`;
			assert.deepEqual(ours(text), await upstreamEvents(text), text);
		}
	}
});

test('chance keeps its probability', () => {
	const node = parseMini('bd? sd?0.25 hh');
	assert.ok(!('error' in node));
	assert.deepEqual(
		events(node, 0).map((e) => [e.value, e.chance]),
		[
			['bd', 0.5],
			['sd', 0.75],
			['hh', 1],
		],
	);
});

test('refuses what it cannot write back', () => {
	for (const text of ['a/2', 'a | b', '{a b, c d e}', 'bd(<3 5>,8)', '0 .. 7', '[a b](3,8)', '<a@2 b>', '']) {
		assert.ok('error' in parseMini(text), text);
	}
});

test('period counts the cycles before the string repeats', () => {
	const p = (text: string) => {
		const node = parseMini(text);
		assert.ok(!('error' in node));
		return period(node);
	};
	assert.equal(p('a b c'), 1);
	assert.equal(p('<a b>'), 2);
	assert.equal(p('<a <b c>>'), 4);
	assert.equal(p('<a b>*2'), 1);
	assert.equal(p('<a b c d>*2'), 2);
	assert.equal(p('a <b c>, <d e f>'), 6);
});

test('bjorklund spreads the hits', () => {
	const x = (hits: boolean[]) => hits.map((h) => (h ? 'x' : '.')).join('');
	assert.equal(x(bjorklund(3, 8)), 'x..x..x.');
	assert.equal(x(bjorklund(5, 8)), 'x.xx.xx.');
	assert.equal(x(euclid(3, 8, 2)), 'x.x..x..');
	assert.equal(x(euclidHits(-3, 8, 0)), '.xx.xx.x');
	assert.deepEqual(findEuclid(euclid(5, 16, 3)), { k: 5, n: 16, r: 3 });
	// On a 16 grid, (3,8) is every other step.
	const sixteen = Array.from({ length: 16 }, (_, i) => i % 2 === 0 && euclid(3, 8)[i / 2]);
	assert.deepEqual(findEuclid(sixteen), { k: 3, n: 8, r: 0 });
	assert.equal(findEuclid(new Array(8).fill(true)), undefined);
});
