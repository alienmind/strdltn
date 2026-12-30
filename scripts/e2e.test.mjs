import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STEP_PARTS } from './e2e.mjs';

const source = readFileSync('src/test/m0.ts', 'utf8');
const between = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));

test('the parts hold every step of the integration test once, in its order', () => {
	const steps = [...between('const STEPS', '\n];').matchAll(/^\t\['(\w+)', run/gm)].map(([, name]) => name);
	const named = [...between('const ONLY_NAMED', ';').matchAll(/'(\w+)'/g)].map(([, name]) => name);
	assert.ok(steps.length > 40);
	// `editor` opens every part.
	assert.deepEqual(Object.values(STEP_PARTS).flat(), steps.filter((name) => name !== 'editor' && !named.includes(name)));
});
