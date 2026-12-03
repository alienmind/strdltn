// Cases for the choice of threads and the helper's download in audioThread.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioHelperKey, audioHelperStoreParts, audioHelperTarballUrl, audioHelperTarEntry, liftPlan, PRIORITY } from './audioThread.ts';

test('liftPlan raises the audio thread and the main thread of a page that plays', () => {
	const plan = liftPlan([
		{ pid: 10, tid: 1, name: 'CrRendererMain' },
		{ pid: 10, tid: 2, name: 'Semi-Realtime AudioWorklet thread' },
		{ pid: 10, tid: 3, name: 'AudioOutputDevice' },
		{ pid: 10, tid: 4, name: '' },
	]);
	assert.deepEqual(plan, [
		{ pid: 10, tid: 1, kind: 'main', priority: PRIORITY.main },
		{ pid: 10, tid: 2, kind: 'audio', priority: PRIORITY.audio },
	]);
});

test('liftPlan leaves alone the pages without an audio thread', () => {
	const plan = liftPlan([
		{ pid: 10, tid: 1, name: 'CrRendererMain' },
		{ pid: 20, tid: 5, name: 'CrRendererMain' },
		{ pid: 20, tid: 6, name: 'Realtime AudioWorklet thread' },
	]);
	assert.deepEqual(
		plan.map((l) => [l.pid, l.tid, l.kind]),
		[
			[20, 5, 'main'],
			[20, 6, 'audio'],
		],
	);
	assert.deepEqual(liftPlan([]), []);
});

test('the helper exists for Windows x64 and arm64 only', () => {
	assert.equal(audioHelperKey('win32', 'x64'), 'win32-x64');
	assert.equal(audioHelperKey('win32', 'arm64'), 'win32-arm64');
	assert.equal(audioHelperKey('win32', 'ia32'), undefined);
	assert.equal(audioHelperKey('darwin', 'arm64'), undefined);
	assert.equal(audioHelperKey('linux', 'x64'), undefined);
});

test('the helper comes from the npm tarball of its platform package', () => {
	assert.equal(audioHelperTarballUrl('3.4.0', 'win32-x64'), 'https://registry.npmjs.org/@koromix/koffi-win32-x64/-/koffi-win32-x64-3.4.0.tgz');
	assert.equal(audioHelperTarEntry('win32-arm64'), 'package/win32_arm64/koffi.node');
	assert.deepEqual(audioHelperStoreParts('3.4.0', 'win32-x64'), ['native', 'koffi-3.4.0', 'win32-x64', 'koffi.node']);
});
