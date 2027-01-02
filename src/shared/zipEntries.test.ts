import assert from 'node:assert/strict';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { blobBytes, readZipEntry, zipEntries } from './zipEntries.ts';

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const encoded = (value: string) => new TextEncoder().encode(value);
const zip = (bytes: Uint8Array) => blobBytes(new Blob([bytes.slice()]));
const files = { 'Kit/Kicks/a.wav': encoded('kick '.repeat(500)), 'Kit/é.wav': [encoded('stored'), { level: 0 }] as [Uint8Array, { level: 0 }], 'Kit/empty/': new Uint8Array() };

test('the files of a zip are listed and read one at a time', async () => {
	const pack = zip(zipSync(files, { comment: 'a comment at the end' }));
	const entries = await zipEntries(pack);
	assert.deepEqual(entries.map(({ path, size }) => [path, size]), [['Kit/Kicks/a.wav', 2500], ['Kit/é.wav', 6]]);
	assert.equal(text(await readZipEntry(pack, entries[0]!)), 'kick '.repeat(500));
	assert.equal(text(await readZipEntry(pack, entries[1]!)), 'stored');
});

test('only the end of the zip is read for the list', async () => {
	const noise = crypto.getRandomValues(new Uint8Array(60_000));
	const bytes = zipSync(Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`${i}.wav`, noise])));
	const pack = zip(bytes);
	let read = 0;
	await zipEntries({ size: pack.size, read: (from, to) => ((read += to - from), pack.read(from, to)) });
	assert.ok(read < bytes.length / 4, `${read} of ${bytes.length}`);
});

test('what is no zip, or a broken one, is refused', async () => {
	await assert.rejects(zipEntries(zip(encoded('RIFF, not a zip, but long enough for the end record'))), /not a zip/);
	const bytes = zipSync(files);
	await assert.rejects(zipEntries(zip(bytes.slice(900))), /damaged|not a zip/);
	const pack = zip(bytes);
	const [entry] = await zipEntries(pack);
	await assert.rejects(readZipEntry(pack, { ...entry!, at: 3 }), /damaged/);
	await assert.rejects(readZipEntry(pack, { ...entry!, method: 99 }), /cannot be read/);
});

test('a file that unpacks to more than the zip says is not taken', async () => {
	const pack = zip(zipSync(files));
	const [entry] = await zipEntries(pack);
	const short = await readZipEntry(pack, { ...entry!, size: 10 }).then((bytes) => bytes.length, () => 0);
	assert.ok(short <= 10);
	await assert.rejects(readZipEntry(pack, { ...entry!, size: 5000 }), /damaged/);
});
