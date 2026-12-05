import assert from 'node:assert/strict';
import { test } from 'node:test';
import { atLeast, engineHost, noBrowserNotice, fileAddress, loopbackRequest, pageQuery, pathBelowToken, readFilePath, relativeBelow, sameSecret } from './enginePage.ts';

const desktop = { setting: 'browser', hasBrowser: true, web: false, remote: false };

test('the browser hosts the engine only when asked and when it can', () => {
	assert.deepEqual(engineHost(desktop), { host: 'browser' });
	assert.deepEqual(engineHost({ ...desktop, setting: 'webview' }), { host: 'webview' });
	assert.deepEqual(engineHost({ ...desktop, setting: undefined }), { host: 'webview' });
	assert.equal(engineHost({ ...desktop, web: true }).host, 'webview');
	assert.equal(engineHost({ ...desktop, remote: true }).host, 'webview');
	assert.match(engineHost({ ...desktop, hasBrowser: false }).why ?? '', /no integrated browser/);
});

test('secrets compare whole', () => {
	assert.equal(sameSecret('abc', 'abc'), true);
	assert.equal(sameSecret('abc', 'abd'), false);
	assert.equal(sameSecret('abc', 'ab'), false);
	assert.equal(sameSecret('', 'a'), false);
});

test('only this server by its loopback names, and only its own pages', () => {
	assert.equal(loopbackRequest(8801, '127.0.0.1:8801', undefined), true);
	assert.equal(loopbackRequest(8801, 'localhost:8801', 'http://localhost:8801'), true);
	assert.equal(loopbackRequest(8801, 'evil.example:8801', undefined), false);
	assert.equal(loopbackRequest(8801, '127.0.0.1:8802', undefined), false);
	assert.equal(loopbackRequest(8801, '127.0.0.1:8801', 'http://evil.example'), false);
	assert.equal(loopbackRequest(8801, undefined, undefined), false);
});

test('a path is answered only below the token', () => {
	assert.equal(pathBelowToken('/t0k/', 't0k'), '');
	assert.equal(pathBelowToken('/t0k', 't0k'), '');
	assert.equal(pathBelowToken('/t0k/engine.js', 't0k'), 'engine.js');
	assert.equal(pathBelowToken('/t0k/files/0/a.wav', 't0k'), 'files/0/a.wav');
	assert.equal(pathBelowToken('/other/engine.js', 't0k'), undefined);
	assert.equal(pathBelowToken('/', 't0k'), undefined);
	assert.equal(pathBelowToken('/engine.js', 't0k'), undefined);
});

test('a file address goes there and back', () => {
	const address = fileAddress('http://127.0.0.1:1/t/', 2, ['samples', 'kick drum', 'a#1.wav']);
	assert.equal(address, 'http://127.0.0.1:1/t/files/2/samples/kick%20drum/a%231.wav');
	assert.deepEqual(readFilePath(address.slice('http://127.0.0.1:1/t/'.length)), { root: 2, segments: ['samples', 'kick drum', 'a#1.wav'] });
});

test('a file path that climbs, hides a separator or is not a sound is refused', () => {
	assert.equal(readFilePath('files/0/../secret.wav'), undefined);
	assert.equal(readFilePath('files/0/a%2F..%2Fb.wav'), undefined);
	assert.equal(readFilePath('files/0/a%5Cb.wav'), undefined);
	assert.equal(readFilePath('files/0/c%3A.wav'), undefined);
	assert.equal(readFilePath('files/0//a.wav'), undefined);
	assert.equal(readFilePath('files/0/notes.txt'), undefined);
	assert.deepEqual(readFilePath('files/0/firmware/obervave.wasm'), { root: 0, segments: ['firmware', 'obervave.wasm'] });
	assert.equal(readFilePath('files/0/firmware/run.exe'), undefined);
	assert.equal(readFilePath('files/x/a.wav'), undefined);
	assert.equal(readFilePath('files/0'), undefined);
	assert.equal(readFilePath('files/0/%E0%A4%A.wav'), undefined);
	assert.deepEqual(readFilePath('files/0/.strdltn/cache/strudel.json'), { root: 0, segments: ['.strdltn', 'cache', 'strudel.json'] });
});

test('a file below a root, by path', () => {
	assert.deepEqual(relativeBelow('/c:/song', '/c:/song/samples/a.wav'), ['samples', 'a.wav']);
	assert.deepEqual(relativeBelow('/c:/song/', '/c:/song/a.wav'), ['a.wav']);
	assert.equal(relativeBelow('/c:/song', '/c:/songs/a.wav'), undefined);
	assert.equal(relativeBelow('/c:/song', '/c:/song/../x.wav'), undefined);
	assert.deepEqual(relativeBelow('/c:/song', '/C:/song/.strdltn/a.wav'), ['.strdltn', 'a.wav']);
	assert.deepEqual(relativeBelow('/C:/song', '/c:/song/a.wav'), ['a.wav']);
});

test('a window without the browser is told which case it is and where the song plays', () => {
	assert.equal(engineHost({ setting: 'browser', hasBrowser: false, web: false, remote: false }).reason, 'old');
	assert.equal(engineHost({ setting: 'browser', hasBrowser: false, web: true, remote: false }).reason, 'web');
	assert.equal(engineHost({ setting: 'browser', hasBrowser: true, web: false, remote: true }).reason, 'remote');
	assert.match(noBrowserNotice('old', '1.100.0'), /VS Code 1\.100\.0 has no integrated browser \(it came with 1\.109;/);
	assert.match(noBrowserNotice('web', '1.149.0'), /VS Code for the Web/);
	assert.match(noBrowserNotice('remote', '1.149.0'), /remote window/);
	for (const reason of ['old', 'web', 'remote', 'failed'] as const) assert.match(noBrowserNotice(reason, '1.0.0'), /Songs play in their editors instead.$/);
});

test('a build that should have the browser by its version but lacks the command is not told to update', () => {
	assert.match(noBrowserNotice('old', '1.138.0', 'Code - OSS'), /Code - OSS 1\.138\.0 has no integrated browser \(the command workbench\.action\.browser\.open is missing/);
	assert.doesNotMatch(noBrowserNotice('old', '1.138.0', 'Code - OSS'), /update/);
	assert.match(noBrowserNotice('failed', '1.149.0', 'Visual Studio Code', 'no page connected in 30 s'), /did not open the engine page \(no page connected in 30 s\)/);
	assert.equal(engineHost({ ...desktop, failed: 'it threw' }).reason, 'failed');
	assert.equal(engineHost({ ...desktop, failed: 'it threw' }).host, 'webview');
	assert.equal(atLeast('1.109.0', '1.109'), true);
	assert.equal(atLeast('1.108.3', '1.109'), false);
	assert.equal(atLeast('1.150.0-insider', '1.109'), true);
	assert.equal(atLeast('2.0.0', '1.109'), true);
});

test('the page address carries the latency after a measurement query, which wins', () => {
	assert.equal(pageQuery(undefined, 'balanced'), '?latency=balanced');
	assert.equal(pageQuery('lead=0.2&latency=playback', '0.05'), '?lead=0.2&latency=playback&latency=0.05');
	assert.equal(new URLSearchParams(pageQuery('latency=playback', 'balanced')).get('latency'), 'playback');
	assert.equal(pageQuery('a b', 'balanced'), '?latency=balanced');
});
