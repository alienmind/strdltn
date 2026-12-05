import assert from 'node:assert/strict';
import test from 'node:test';
import { diagnosticsReport, type HostFacts, PAGE_PREFIX, pageLines, pagePerf } from './diagnostics.ts';

const host: HostFacts = {
	identity: 'strdltn 0.7.0 (build abc, production)',
	vscode: '1.99.0',
	appName: 'Code - OSS',
	appHost: 'desktop',
	uiKind: 'Desktop',
	electron: '34.0.0',
	chrome: '132.0.0',
	node: '20.18.0',
	platform: 'linux',
	arch: 'x64',
	osRelease: '6.8.0',
	sandbox: 'Flatpak com.visualstudio.code-oss',
	midi: 'not installed',
};

test('the report names the editor, the runtime and the sandbox', () => {
	const lines = diagnosticsReport(host, []);
	assert.ok(lines.includes('Code - OSS 1.99.0, host desktop, ui Desktop'));
	assert.ok(lines.includes('Electron 34.0.0, Chrome 132.0.0, Node 20.18.0'));
	assert.ok(lines.includes('linux x64 6.8.0, Flatpak com.visualstudio.code-oss'));
	assert.ok(lines.includes('0 open songs'));
});

test('a song whose page never loaded says so and has no page lines', () => {
	const lines = diagnosticsReport(host, [{ file: 'demo.strudel', mode: 'editor', ready: false, started: false, audio: 'suspended', needsClick: false, page: [] }]);
	assert.ok(lines.includes('* demo.strudel (editor): page not loaded'));
	assert.ok(!lines.some((line) => line.includes('did not answer')));
});

test('a loaded song shows its audio state and the page lines without their prefix', () => {
	const page = pageLines({ userAgent: 'UA', audio: 'suspended', sampleRate: 48000, baseLatency: 0.01, latencyHint: 'balanced', audioWorklet: true, activated: false, visibility: 'visible', sounds: 12 });
	assert.ok(page.every((line) => line.startsWith(PAGE_PREFIX)));
	const lines = diagnosticsReport(host, [{ file: 'demo.strudel', mode: 'editor', ready: true, started: false, audio: 'suspended', needsClick: true, page }]);
	assert.ok(lines.includes('* demo.strudel (editor): stopped, audio suspended, waits for a click'));
	assert.ok(lines.includes('  audio suspended, 48000 Hz, latency hint balanced, base latency 10 ms, output latency ?, AudioWorklet yes'));
	assert.ok(lines.includes('  clicked no, visible, 12 sounds loaded'));
});

test('a loaded page that does not answer is named', () => {
	const lines = diagnosticsReport(host, [{ file: 'a.strudel', mode: 'native', ready: true, started: true, audio: 'running', needsClick: false, page: [] }]);
	assert.ok(lines.includes('  the page did not answer'));
});

test('the performance check reads the latencies and the underruns back from the page lines', () => {
	const lines = pageLines({ userAgent: 'UA', audio: 'running', sampleRate: 48000, baseLatency: 0.0107, outputLatency: 0.043, audioWorklet: true, visibility: 'visible', sounds: 3, underruns: 4, playedS: 95.4 });
	assert.ok(lines.includes(`${PAGE_PREFIX}output underruns 4 in 95 s of sound`));
	assert.deepEqual(pagePerf(lines), { baseLatencyMs: 11, outputLatencyMs: 43, underruns: 4, playedS: 95 });
	const silent = pageLines({ userAgent: 'UA', audio: 'suspended', audioWorklet: true, visibility: 'visible', sounds: 0 });
	assert.ok(silent.includes(`${PAGE_PREFIX}output underruns not reported (no playbackStats)`));
	assert.deepEqual(pagePerf(silent), { baseLatencyMs: undefined, outputLatencyMs: undefined });
});
