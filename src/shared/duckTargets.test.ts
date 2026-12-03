// Cases for the duck wrap in duckTargets.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type DuckController, wrapDuckTargets } from './duckTargets.ts';

/** A controller like superdough's: duck fails for an orbit that was never made. */
function controller(): DuckController & { ducked: unknown[]; missing: unknown[]; made: number } {
	const c = {
		nodes: { 1: {} } as Record<string, unknown>,
		ducked: [] as unknown[],
		missing: [] as unknown[],
		made: 0,
		getOrbit(orbit: number | string) {
			c.made++;
			c.nodes[orbit] ??= {};
			return c.nodes[orbit];
		},
		duck(targets: unknown) {
			for (const t of [targets].flat()) (c.nodes[t as number] == null ? c.missing : c.ducked).push(t);
		},
	};
	return c;
}

test('duckTargets: an orbit not played yet is made before it is ducked', () => {
	const c = controller();
	wrapDuckTargets(c);
	c.duck([2, 7], 0, 0.1, 1);
	assert.deepEqual(c.ducked, [2, 7]);
	assert.deepEqual(c.missing, []);
});

test('duckTargets: an orbit that exists is not made again, a single target and a numeric string work', () => {
	const c = controller();
	wrapDuckTargets(c);
	c.duck(1);
	c.duck('3');
	assert.equal(c.made, 1);
	assert.deepEqual(c.ducked, [1, '3']);
});

test('duckTargets: wrapping twice wraps once, and no controller is no error', () => {
	const c = controller();
	wrapDuckTargets(c);
	const once = c.duck;
	wrapDuckTargets(c);
	assert.equal(c.duck, once);
	wrapDuckTargets(undefined);
});
