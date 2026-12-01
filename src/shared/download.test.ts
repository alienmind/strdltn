import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { consentDetail } from './download.ts';
import { midiTarballUrl } from './midiNative.ts';
import { FM1_NATIVE_VERSION, nativeTargetFor } from './nativeFm1.ts';

// The offers as src/extension/midiNative.ts and src/extension/nativeFm1.ts build them. They live in vscode code, so the
// test repeats their `what` and `origin`; a change there should change these lines too.
const midiVersion = JSON.parse(readFileSync('node_modules/@julusian/midi/package.json', 'utf8')).version as string;

test('N3: the MIDI download warning names the package, its authors, the license, the URL and the folder', () => {
	const detail = consentDetail({
		what: `MIDI support (@julusian/midi ${midiVersion})`,
		origin: 'Julian Waller and contributors, MIT license',
		url: midiTarballUrl(midiVersion),
		storeDir: 'C:\\store\\native',
	});
	assert.equal(midiVersion, '3.9.0');
	const lines = detail.split('\n');
	assert.equal(lines[2], 'MIDI support (@julusian/midi 3.9.0)');
	assert.equal(lines[3], 'by Julian Waller and contributors, MIT license');
	assert.ok(lines.includes('From: https://registry.npmjs.org/@julusian/midi/-/midi-3.9.0.tgz'), detail);
	assert.ok(lines.includes('Kept in: C:\\store\\native'), detail);
	assert.match(lines.at(-1)!, /Accept only if you trust that URL\.$/);
});

test('N6: the FM-1 emulator warning names fm1-live, Joakim Eriksson, MIT and the fm1-emu release URL', () => {
	const target = nativeTargetFor('win32', 'x64');
	assert.ok(target);
	const detail = consentDetail({
		what: `the native FM-1 emulator (fm1-live ${FM1_NATIVE_VERSION})`,
		origin: 'Joakim Eriksson (fm1-emu), MIT license',
		url: target.url,
		storeDir: 'C:\\store\\firmware',
	});
	assert.equal(FM1_NATIVE_VERSION, '0.5.1');
	assert.match(detail, /fm1-live 0\.5\.1/);
	assert.match(detail, /by Joakim Eriksson \(fm1-emu\), MIT license/);
	assert.match(detail, /From: https:\/\/github\.com\/joakimeriksson\/fm1-emu\/releases\/download\/v0\.5\.1\//);
	assert.match(detail, /Accept only if you trust that URL\.$/);
});
