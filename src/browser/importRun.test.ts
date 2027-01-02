import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type PackFile, sortFiles } from '../shared/packImport.ts';
import type { PackAnswer, PackQuestion } from '../shared/packMessages.ts';
import { sha256Hex } from '../shared/sha256.ts';
import { ImportRun } from './importRun.ts';

const bytesOf = (text: string) => new Uint8Array(new TextEncoder().encode(text));

/** A samples folder in the memory, which answers as the host does. */
function setup(files: Record<string, string>, { there = {}, room, refuse }: { there?: Record<string, string>; room?: number; refuse?: string } = {}) {
	const folder = new Map(Object.entries(there));
	const asked: string[] = [];
	let written: string[] = [];
	const answer = async (question: PackQuestion): Promise<PackAnswer> => {
		asked.push(question.type);
		if (question.type === 'packLook') return { folder: 'samples', there: [...folder].map(([path, text]): PackFile => ({ path, size: text.length, ...(question.sizes.includes(text.length) ? { hash: sha256Hex(text) } : {}) })) };
		if (question.type === 'packWrite') {
			if (refuse && question.to.includes(refuse)) return { error: 'the disk is full' };
			folder.set(question.to, new TextDecoder().decode(question.data));
			written.push(question.to);
		}
		if (question.type === 'packUndo') for (const path of written) folder.delete(path);
		if (question.type !== 'packWrite') written = [];
		return {};
	};
	const reads: string[] = [];
	const given = Object.entries(files).map(([path, text]) => ({ path, size: text.length, read: async () => (reads.push(path), bytesOf(text)) }));
	const hooks = { ask: answer, room: async () => room, changed: (): void => undefined };
	return { folder, asked, reads, hooks, run: new ImportRun('kit', sortFiles(given, () => true), hooks) };
}

const files = { 'Kick.wav': 'boom', 'Snare.wav': 'crack', 'again/Kick.wav': 'boom' };

test('an import copies each sound once, and a second one nothing', async () => {
	const { run, folder, asked, reads, hooks } = setup(files);
	await run.look();
	assert.equal(run.phase, 'ready');
	assert.deepEqual([run.plan.writes.length, run.plan.twice.length], [2, 1]);
	assert.deepEqual(reads.sort(), ['Kick.wav', 'again/Kick.wav'], 'only files of one size are compared');
	assert.equal(folder.size, 0, 'nothing is written before the start');
	await run.start();
	assert.equal(run.phase, 'done');
	assert.deepEqual([...folder], [['kit_bd/0000_Kick.wav', 'boom'], ['kit_sd/0000_Snare.wav', 'crack']]);
	assert.equal(asked.at(-1), 'packDone');
	const again = new ImportRun('kit', run.sorting, hooks);
	await again.look();
	assert.deepEqual([again.plan.writes.length, again.plan.twice.length], [0, 3]);
	await again.start();
	assert.equal(folder.size, 2);
});

test('a write that fails takes the others back and says why', async () => {
	const { run, folder } = setup(files, { there: { 'kit_bd/0000_old.wav': 'old' }, refuse: 'kit_sd' });
	await run.look();
	await run.start();
	assert.deepEqual([run.phase, run.problem], ['ready', 'the disk is full']);
	assert.deepEqual([...folder.keys()], ['kit_bd/0000_old.wav']);
});

test('a cancel in the middle leaves nothing behind', async () => {
	const { run, folder, asked, hooks } = setup(files);
	await run.look();
	let cancelled: Promise<void> | undefined;
	hooks.changed = () => void (run.progress.done === 1 && (cancelled ??= run.cancel()));
	await run.start();
	await cancelled;
	assert.equal(folder.size, 0);
	assert.ok(!asked.includes('packDone'));
	assert.equal(run.phase, 'ready');
});

test('no room is said before the first file', async () => {
	const { run, folder, asked } = setup(files, { room: 5 });
	await run.look();
	await run.start();
	assert.match(run.problem ?? '', /needs 1 MB/);
	assert.ok(!asked.includes('packWrite') && !folder.size);
});

test('another name is looked up, and a wrong one is not', async () => {
	const { run, asked } = setup(files);
	await run.look();
	run.hold();
	await run.start();
	assert.ok(!asked.includes('packWrite'), 'no import under the name before');
	await run.rename('tr909');
	assert.match(run.problem ?? '', /drum machine/);
	assert.equal(asked.length, 1);
	await run.rename('other');
	assert.equal(run.plan.writes[0]?.to, 'other_bd/0000_Kick.wav');
	run.move(run.sounds, undefined);
	assert.equal(run.plan.writes.length, 0);
});

test('a file that cannot be read ends the look with its reason', async () => {
	const { run } = setup(files);
	run.sounds[0]!.file.read = () => Promise.reject(new Error('Kick.wav in the zip is damaged'));
	await run.look();
	assert.equal(run.problem, 'Kick.wav in the zip is damaged');
});
