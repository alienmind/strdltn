import assert from 'node:assert/strict';
import test from 'node:test';
import { readTar } from './tar.ts';

const encoder = new TextEncoder();

function header(name: string, size: number, type: string, prefix = ''): Uint8Array {
	const block = new Uint8Array(512);
	block.set(encoder.encode(name).subarray(0, 100), 0);
	block.set(encoder.encode(size.toString(8).padStart(11, '0')), 124);
	block[156] = type.charCodeAt(0);
	block.set(encoder.encode('ustar'), 257);
	block.set(encoder.encode(prefix), 345);
	return block;
}

function entry(name: string, body: string, type = '0', prefix = ''): Uint8Array[] {
	const data = encoder.encode(body);
	const padded = new Uint8Array(Math.ceil(data.length / 512) * 512);
	padded.set(data);
	return [header(name, data.length, type, prefix), padded];
}

function tar(...parts: Uint8Array[][]): Uint8Array {
	const blocks = [...parts.flat(), new Uint8Array(1024)];
	const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
	let at = 0;
	for (const block of blocks) {
		out.set(block, at);
		at += block.length;
	}
	return out;
}

const decode = (bytes: Uint8Array | undefined) => (bytes ? new TextDecoder().decode(bytes) : undefined);

test('reads regular files with their paths and contents', () => {
	const files = readTar(tar(entry('package/package.json', '{"version":"3.9.0"}'), entry('package/prebuilds/midi-win32-x64/node-napi-v7.node', 'MZ'.repeat(300))));
	assert.equal(decode(files.get('package/package.json')), '{"version":"3.9.0"}');
	assert.equal(files.get('package/prebuilds/midi-win32-x64/node-napi-v7.node')?.length, 600);
});

test('joins the ustar prefix, and takes GNU long names and pax paths', () => {
	const long = `package/${'x'.repeat(120)}.node`;
	const files = readTar(
		tar(
			entry('b.txt', 'B', '0', 'package/deep'),
			entry('././@LongLink', long, 'L'),
			entry('cut-name', 'L'),
			entry('PaxHeader', `30 path=package/pax-named.txt\n`, 'x'),
			entry('short', 'P'),
		),
	);
	assert.equal(decode(files.get('package/deep/b.txt')), 'B');
	assert.equal(decode(files.get(long)), 'L');
	assert.equal(decode(files.get('package/pax-named.txt')), 'P');
});

test('skips folders and links, and stops at the end blocks', () => {
	const files = readTar(tar(entry('package/', '', '5'), entry('package/link', '', '2'), entry('package/a', 'A')));
	assert.deepEqual([...files.keys()], ['package/a']);
});

test('throws on a cut archive', () => {
	const whole = tar(entry('package/a', 'A'.repeat(1000)));
	assert.throws(() => readTar(whole.subarray(0, 700)), /cut short/);
});
