import assert from 'node:assert/strict';
import test from 'node:test';
import { midiPrebuildKey, midiStoreParts, midiTarballUrl, midiTarEntry, songUsesMidi } from './midiNative.ts';

test('finds the prebuild of a platform, and none for a missing one', () => {
	assert.equal(midiPrebuildKey('win32', 'x64', false), 'win32-x64');
	assert.equal(midiPrebuildKey('linux', 'x64', true), 'linux-x64-musl');
	assert.equal(midiPrebuildKey('darwin', 'arm64', false), 'darwin-arm64');
	assert.equal(midiPrebuildKey('linux', 'arm64', true), undefined);
	assert.equal(midiPrebuildKey('freebsd', 'x64', false), undefined);
});

test('names the tarball, the entry inside it and the place it is kept', () => {
	assert.equal(midiTarballUrl('3.9.0'), 'https://registry.npmjs.org/@julusian/midi/-/midi-3.9.0.tgz');
	assert.equal(midiTarEntry('win32-x64'), 'package/prebuilds/midi-win32-x64/node-napi-v7.node');
	assert.deepEqual(midiStoreParts('3.9.0', 'linux-x64'), ['native', 'midi-3.9.0', 'midi-linux-x64', 'node-napi-v7.node']);
});

test('tells a song that uses MIDI hardware', () => {
	assert.ok(songUsesMidi('$: note("c3").midi("IAC")'));
	assert.ok(songUsesMidi('$: note("c3").midiin("Keys")'));
	assert.ok(songUsesMidi('const cc = await midin("Faders")'));
	assert.ok(songUsesMidi('$: s("bd").lpf(knob(1).range(200, 2000))') === false);
	assert.ok(songUsesMidi('$: s("bd").gain(x.knob (1))'));
	assert.ok(songUsesMidi('midikeys("Keys")'));
	assert.ok(!songUsesMidi('$: s("bd sd").bank("tr909")'));
	assert.ok(!songUsesMidi('// play the midi file later'));
});
