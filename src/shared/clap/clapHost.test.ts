import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ClapHost } from './clapHost.ts';

// A gain with a switch and a level meter: parameter 1 is the gain in dB, 2 turns it on.
const module = new WebAssembly.Module(readFileSync(new URL('../../test/fixtures/gain.wasm', import.meta.url)));
const still = { playing: false, recording: false, seconds: 0, tempo: 120 };

function run(host: ClapHost, blocks: number, level = 0.25): number {
	const input = [new Float32Array(128).fill(level), new Float32Array(128).fill(level)];
	const output = [new Float32Array(128), new Float32Array(128)];
	for (let i = 0; i < blocks; i++) {
		assert.ok(host.process(input, output, still));
		host.idle();
	}
	return output[1]?.[127] ?? 0;
}

test('reads who the plugin is and its page', () => {
	const host = new ClapHost(module);
	assert.equal(host.descriptor.id, 'com.example.template');
	assert.ok(host.descriptor.features.includes('audio-effect'));
	assert.match(new TextDecoder().decode(host.page()), /<html|<!doctype/i);
	host.destroy();
});

test('the sound passes unchanged, and a parameter changes it', () => {
	const host = new ClapHost(module);
	host.activate(48000);
	assert.equal(run(host, 4), 0.25);
	host.setParam(1, 6);
	assert.ok(Math.abs(run(host, 400) - 0.25 * 10 ** (6 / 20)) < 1e-3);
	host.destroy();
});

test('a saved state brings the parameters back in another copy', () => {
	const first = new ClapHost(module);
	first.activate(48000);
	first.setParam(1, -12);
	run(first, 4);
	const state = first.saveState();
	assert.ok(state);
	const second = new ClapHost(module);
	second.activate(48000);
	assert.ok(second.loadState(state));
	assert.ok(Math.abs(run(second, 400) - 0.25 * 10 ** (-12 / 20)) < 1e-3);
	assert.equal(second.loadState(new Uint8Array([1, 2, 3])), false);
});

test('the page says hello and gets the parameters', () => {
	const got: string[] = [];
	const host = new ClapHost(module, {
		send: (message) => {
			got.push(new TextDecoder().decode(message));
			return true;
		},
	});
	host.activate(48000);
	host.receive(new Uint8Array(['H'.charCodeAt(0), 0, 0, 0]));
	run(host, 2);
	assert.ok(got.some((message) => message.startsWith('I') && message.includes('Gain')));
});

test('a file that is no plugin is refused with the reason', () => {
	const empty = new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
	assert.throws(() => new ClapHost(empty), /not a CLAP plugin/);
});
