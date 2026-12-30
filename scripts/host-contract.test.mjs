// Runs the contract of the hosts (src/test/contract/) on the web page's host. VS Code runs the same cases as the step
// `hostContract` of the integration test.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

/** What the page's build puts in place of these two: no files of the page, and no commands. */
const empty = {
	name: 'empty',
	setup: (on) => {
		on.onResolve({ filter: /^strdltn:/ }, ({ path }) => ({ path, namespace: 'empty' }));
		on.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'export const pageFiles = {}; export const manifest = { version: "0", commands: [], settings: [] };' }));
	},
};

test('the web host keeps the contract', async (t) => {
	const { outputFiles } = await build({ entryPoints: ['src/test/contract/web.ts'], bundle: true, write: false, format: 'esm', platform: 'browser', target: 'es2022', tsconfig: 'tsconfig.web.json', plugins: [empty] });
	// The worker's line to its page: nobody listens.
	globalThis.postMessage = () => undefined;
	const { contractOfTheWeb } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
	const checks = [];
	await contractOfTheWeb((label, actual, expected) => checks.push({ label, actual, expected }));
	assert.ok(checks.length > 40);
	for (const { label, actual, expected } of checks) await t.test(label, () => assert.deepEqual(actual, expected));
});
