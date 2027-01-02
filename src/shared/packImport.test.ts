import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type GivenFile, isPackPath, MAX_FILE, packName, packNameProblem, planImport, sameSizes, sortFiles, withoutTopFolder } from './packImport.ts';

const plays = (path: string) => !path.endsWith('.aif');
const file = (path: string, size = 100): GivenFile => ({ path, size });
const sounds = (...paths: string[]) => sortFiles(paths.map((path) => file(path)), plays).sounds;
const plan = (given: ReturnType<typeof sounds>, there: Parameters<typeof planImport>[2] = [], hashes = new Map<GivenFile, string>()) => planImport('kit', given, there, hashes);

test('the sounds are sorted, and the rest is counted', () => {
	const sorting = sortFiles([file('Kick 10.wav'), file('Kick 2.wav'), file('odd one.wav'), file('cover.jpg'), file('hat.aif'), file('._Kick 2.wav'), file('__MACOSX/a.wav'), file('.hidden/a.wav'), file('empty.wav', 0), file('long.wav', MAX_FILE + 1)], plays);
	assert.deepEqual(sorting.sounds.map(({ file: { path }, category, verdict }) => [path, category, verdict?.by]), [['Kick 2.wav', 'bd', 'name'], ['Kick 10.wav', 'bd', 'name'], ['odd one.wav', 'misc', undefined]]);
	assert.deepEqual([sorting.others, sorting.unplayable, sorting.wrongSize], [1, 1, 2]);
	assert.equal(sortFiles([file('hat.aif')], () => true).sounds.length, 1);
});

test('the one folder around everything is the name of the pack', () => {
	assert.deepEqual(withoutTopFolder([file('Loops Vol 1/Kicks/1.wav'), file('Loops Vol 1/a.wav'), file('__MACOSX/Loops Vol 1/a.wav')]), { name: 'Loops Vol 1', files: [file('Kicks/1.wav'), file('a.wav')] });
	assert.equal(withoutTopFolder([file('a/1.wav'), file('b/1.wav')]).name, undefined);
	assert.equal(withoutTopFolder([file('a.wav')]).name, undefined);
	assert.equal(withoutTopFolder([]).name, undefined);
});

test('a name of a pack is one word, and not the one of a drum machine', () => {
	assert.equal(packName('909 From Mars!'), 'pack_909_from_mars');
	assert.equal(packName('Été Drums.zip'), 'ete_drums');
	assert.equal(packName(undefined), 'pack');
	assert.ok(packName('x'.repeat(100)).length <= 40);
	assert.equal(packNameProblem('my_kit'), undefined);
	for (const wrong of ['', 'My Kit', '9kit', 'kit_', '../kit', 'RolandTR909', 'tr909', 'rolandtr909']) assert.ok(packNameProblem(wrong), wrong);
});

test('every sound gets a number and keeps its name', () => {
	const { writes, bytes } = plan(sounds('a/Kick Deep.wav', 'b/Kick Deep.WAV', 'Snare #1 (dry).mp3', 'Hé.wav'));
	assert.deepEqual(writes.map(({ to }) => to), ['kit_bd/0000_Kick_Deep.wav', 'kit_bd/0001_Kick_Deep.wav', 'kit_misc/0000_He.wav', 'kit_sd/0000_Snare_1_dry.mp3']);
	assert.equal(bytes, 400);
	assert.ok(writes.every(({ to }) => isPackPath('kit', to)));
});

test('a new file comes after the ones there, so no variation of a song moves', () => {
	const after = (...names: string[]) => {
		const { to } = plan(sounds('Kick A.wav'), names.map((name) => ({ path: `kit_bd/${name}`, size: 1 }))).writes[0]!;
		const added = to.split('/')[1]!;
		assert.equal([...names, added].sort((a, b) => a.localeCompare(b)).at(-1), added, names.join());
		assert.ok(isPackPath('kit', to));
		return added;
	};
	assert.equal(after('0000_x.wav', '0007_y.wav'), '0008_Kick_A.wav');
	assert.equal(after('deep.wav'), 'z0000_Kick_A.wav');
	assert.equal(after('deep.wav', 'z0000_Kick_A.wav'), 'z0001_Kick_A.wav');
	after('zz top.wav');
	after('zzz.wav', 'é.wav');
});

test('the same bytes are written once, also when they are in another category', () => {
	const given = sortFiles([file('Kick 1.wav', 10), file('copy/Kick 1.wav', 10), file('Snare.wav', 20), file('Clap.wav', 30)], plays).sounds;
	const there = [{ path: 'kit_fx/0000_s.wav', size: 20, hash: 'snare' }];
	const compared = sameSizes(given, there);
	assert.deepEqual(compared.map(({ file: { path } }) => path), ['copy/Kick 1.wav', 'Kick 1.wav', 'Snare.wav']);
	const hashes = new Map(compared.map(({ file: one }) => [one, one.size === 10 ? 'kick' : 'snare']));
	const { writes, twice } = plan(given, there, hashes);
	assert.deepEqual(writes.map(({ to }) => to), ['kit_cp/0000_Clap.wav', 'kit_bd/0000_Kick_1.wav']);
	assert.equal(twice.length, 2);
});

test('a sound that is left out is not written', () => {
	const [kick] = sounds('kick.wav');
	assert.equal(plan([{ ...kick!, category: undefined }]).writes.length, 0);
});

test('only a file of the pack may be written', () => {
	for (const path of ['kit_bd/0000_a.wav', 'kit_loop/z0012_a-b.ogg']) assert.ok(isPackPath('kit', path), path);
	for (const path of ['kit_bd/../0000_a.wav', '../kit_bd/0000_a.wav', 'kit_bd/0000_a.js', 'kit_bd/a.wav', 'other_bd/0000_a.wav', 'kit_nope/0000_a.wav', 'kit_bd\\0000_a.wav', 'kit_bd/0000_a b.wav', 5, undefined]) assert.ok(!isPackPath('kit', path), String(path));
	assert.ok(!isPackPath('../kit', '../kit_bd/0000_a.wav'));
});
