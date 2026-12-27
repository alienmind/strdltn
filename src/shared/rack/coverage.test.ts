import assert from 'node:assert/strict';
import test from 'node:test';
import { standingOf } from './coverage.ts';
import { FAMILIES, PICTURED } from './faces.ts';
import type { Signature } from './types.ts';

interface Doc {
	name?: string;
	synonyms?: string[];
	kind?: string;
	meta?: { filename?: string };
}

/** Upstream's reference, from the package itself: `dist/` may not be built. A name of its own type: the package has none. */
async function reference(): Promise<Signature[]> {
	const { reference: found } = (await import('@strudel/reference' as string)) as { reference: { docs: Doc[] } };
	return found.docs.flatMap((d) => (d.name && !d.name.startsWith('_') && d.kind !== 'package' ? [{ name: d.name, ...(d.synonyms ? { synonyms: d.synonyms } : {}), ...(d.meta?.filename ? { file: d.meta.filename } : {}) }] : []));
}

test('every function of the reference has a place in the Rack, or a reason why it has none', async () => {
	const unknown = (await reference()).filter((s) => !standingOf(s)).map((s) => `${s.file}:${s.name}`);
	assert.deepEqual([...new Set(unknown)], []);
});

test('no function is in two families, or in one and pictured too', () => {
	const names = FAMILIES.flatMap((f) => Object.keys(f.calls));
	assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i || PICTURED.has(n)), []);
});

test('what the menu adds is a call of the function it is listed under', () => {
	for (const family of FAMILIES) for (const [name, add] of Object.entries(family.calls)) assert.ok(!add || add.startsWith(`.${name}(`), `${name}: ${add}`);
});
