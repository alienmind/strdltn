// What every host of the tool promises (src/host/model/), as cases that run on each of them: in VS Code as a step of the
// integration test (m0/hostContract.ts), and for the web page in Node (web.ts). A host that behaves differently in a
// detail breaks a feature on one of them only, and nobody looks for it there.
import type { Actions, Disk, Project, Settings, Stores } from '../../host/model/model';
import { Place } from '../../host/model/place';
import type { Song, SongChange, SongEdit, Songs } from '../../host/model/song';
import { until } from '../m0/wait';

export interface Host {
	actions: Actions;
	disk: Disk;
	project: Project;
	settings: Settings;
	songs: Songs;
	stores: Stores;
}

export interface Contract {
	host: Host;
	/** An empty folder of the project. The cases write in it. */
	folder: Place;
	check(label: string, actual: unknown, expected: unknown): void;
}

/** A disk's watcher and a file that another program wrote arrive when the system says so. */
const LATE_MS = 15_000;

const fails = (work: Promise<unknown>): Promise<boolean> => work.then(() => false, () => true);
const names = (entries: { name: string; folder: boolean }[] | undefined) => entries?.map(({ name, folder }) => (folder ? `${name}/` : name)).sort();

/** The text after edits that were all made on `text`. */
function edited(text: string, edits: readonly SongEdit[]): string {
	let out = text;
	for (const { from, to, insert } of [...edits].sort((a, b) => b.from - a.from)) out = out.slice(0, from) + insert + out.slice(to);
	return out;
}

/** The edit that puts `insert` in the place of `word`. */
function swap(song: Song, word: string, insert: string): SongEdit {
	const from = song.text.indexOf(word);
	return { from, to: from + word.length, insert };
}

async function readsAndWrites({ host: { disk }, folder, check }: Contract): Promise<void> {
	const file = folder.at('disk', 'deep', 'a.txt');
	await disk.write(file, 'one\r\ntwo \u00e9');
	check('a write makes the folders above the file', names(await disk.list(folder.at('disk'))), ['deep/']);
	check('a text comes back as it was written', await disk.text(file), 'one\r\ntwo \u00e9');
	await disk.write(file, new Uint8Array([0, 255, 7]));
	check('bytes come back as they were written', [...(await disk.read(file))], [0, 255, 7]);
	const facts = await disk.facts(file);
	check('the facts of a file', [facts?.folder, facts?.size, (facts?.written ?? 0) > 0], [false, 3, true]);
	check('the facts of a folder', (await disk.facts(folder.at('disk')))?.folder, true);
	check('nothing there has no facts', await disk.facts(folder.at('none.txt')), undefined);
	check('no folder has no list', await disk.list(folder.at('none')), undefined);
	check('a file has no list', await disk.list(file), undefined);
	check('the read of a missing file fails', await fails(disk.read(folder.at('none.txt'))), true);
}

async function movesAndRemoves({ host: { disk }, folder, check }: Contract): Promise<void> {
	const [from, to] = [folder.at('move', 'a.txt'), folder.at('move', 'b.txt')];
	await disk.write(from, 'a');
	await disk.write(to, 'b');
	check('a move does not write over a file', [await fails(disk.move(from, to)), await disk.text(to)], [true, 'b']);
	await disk.move(from, to, { replace: true });
	check('a move that may replace does', [await disk.facts(from), await disk.text(to)], [undefined, 'a']);
	check('the move of a missing file fails', await fails(disk.move(from, folder.at('move', 'c.txt'))), true);
	await disk.makeFolder(folder.at('move', 'empty'));
	await disk.makeFolder(folder.at('move', 'empty'));
	await disk.move(folder.at('move'), folder.at('moved'));
	check('a folder moves with all that is in it', [names(await disk.list(folder.at('moved'))), await disk.list(folder.at('move'))], [['b.txt', 'empty/'], undefined]);
	await disk.remove(folder.at('moved', 'b.txt'));
	await disk.remove(folder.at('moved', 'empty'));
	check('a folder stays when the last file in it goes', await disk.list(folder.at('moved')), []);
	await disk.write(folder.at('moved', 'c', 'd.txt'), 'd');
	await disk.remove(folder.at('moved'));
	check('a folder goes with all that is in it', await disk.facts(folder.at('moved', 'c', 'd.txt')), undefined);
	check('what is gone already is removed without an error', [await fails(disk.remove(folder.at('moved'))), await fails(disk.remove(folder.at('none.txt')))], [false, false]);
}

async function finds({ host: { disk, project }, folder, check }: Contract): Promise<void> {
	const root = project.folderOf(folder);
	const start = root?.below(folder)?.join('/') ?? '';
	for (const path of ['one.strudel', 'two.txt', 'in/three.strudel']) await disk.write(folder.at('find', path), 'x');
	const found = async (glob: string, without?: string) => (await project.find(`${start}/find/${glob}`, { without })).map((place) => folder.at('find').below(place)?.join('/')).sort();
	await until(async () => (await found('**/*')).length === 3, LATE_MS);
	check('a glob finds files in every folder below', await found('**/*.strudel'), ['in/three.strudel', 'one.strudel']);
	check('a glob with one star stays in its folder', await found('*.{strudel,txt}'), ['one.strudel', 'two.txt']);
	check('a search leaves out what it is told to', await found('**/*', '**/in/**'), ['one.strudel', 'two.txt']);
	check('a search stops at the most', (await project.find(`${start}/find/**/*`, { most: 1 })).length, 1);
	check('a file reads as its path in the project', project.label(folder.at('find', 'one.strudel'), false), `${start}/find/one.strudel`);
}

async function watches({ host: { disk, project }, folder, check }: Contract): Promise<void> {
	const at = folder.at('watch');
	await disk.makeFolder(at);
	const watcher = project.watch('**/*.strudel', at);
	const heard: string[] = [];
	const note = (kind: string) => (place: Place) => void heard.push(`${kind} ${at.below(place)?.join('/')}`);
	watcher.onCreate(note('create'));
	watcher.onChange(note('change'));
	watcher.onRemove(note('remove'));
	const hears = (event: string) => until(() => heard.includes(event), LATE_MS);
	await disk.write(at.at('a.txt'), '1');
	await disk.write(at.at('a.strudel'), '1');
	check('a watcher hears of a new file', await hears('create a.strudel'), true);
	await disk.write(at.at('a.strudel'), '1 2');
	check('a watcher hears of a change', await hears('change a.strudel'), true);
	await disk.remove(at.at('a.strudel'));
	check('a watcher hears of a removal', await hears('remove a.strudel'), true);
	check('a watcher hears only what its glob names', heard.filter((event) => !event.endsWith(' a.strudel')), []);
	watcher.dispose();
}

async function edits({ host: { disk, songs }, folder, check }: Contract): Promise<void> {
	const place = folder.at('edits.strudel');
	await disk.write(place, 'one two three\n');
	const song = await songs.read(place);
	check('a song knows its file', [song.key, song.name, song.strudel, song.unsaved, song.closed], [place.key, 'edits.strudel', true, false, false]);
	check('one file is one song', [(await songs.read(place)) === song, songs.find(place) === song, songs.find(place.key) === song, songs.open.includes(song)], [true, true, true, true]);
	check('the read of a missing song fails', await fails(songs.read(folder.at('none.strudel'))), true);

	const changes: SongChange[] = [];
	const listening = songs.onChange((change) => change.song === song && void changes.push({ song, edits: change.edits }));
	const [before, version] = [song.text, song.version];
	check('edits count from the text as it is', [await song.edit([swap(song, 'one', '1'), swap(song, 'three', '3 4'), swap(song, 'two', 'zwei')]), song.text], [true, '1 zwei 3 4\n']);
	check('the version goes up', song.version > version, true);
	check('one step is one change', changes.length, 1);
	check('the change says what happened to the text before', edited(before, changes[0]?.edits ?? []), song.text);
	check('an insertion', [await song.edit([{ from: 1, to: 1, insert: '!' }]), song.text], [true, '1! zwei 3 4\n']);
	check('nothing to do is no failure', [await song.edit([]), song.text], [true, '1! zwei 3 4\n']);
	check('edits that overlap change nothing', [await song.edit([{ from: 0, to: 4, insert: 'a' }, { from: 2, to: 6, insert: 'b' }]).catch(() => false), song.text], [false, '1! zwei 3 4\n']);
	listening.dispose();
	check('a save writes the file', [await song.save(), await disk.text(place)], [true, '1! zwei 3 4\n']);
}

/** Two writers do not wait for each other: a knob on a page and a button of another one. */
async function crossingEdits({ host: { disk, songs }, folder, check }: Contract): Promise<void> {
	const place = folder.at('crossing.strudel');
	await disk.write(place, 'aaa bbb ccc\n');
	const song = await songs.read(place);
	const write = async (word: string, insert: string) => {
		for (let i = 0; i < 20; i++) if (await song.edit([swap(song, word, insert)])) return true;
		return false;
	};
	const done = await Promise.all([write('aaa', 'a longer one'), write('ccc', 'c'), write('bbb', '')]);
	check('an edit that says it was made was made where it was meant', [done, song.text], [[true, true, true], 'a longer one  c\n']);
	await song.save();
}

async function lineEndings({ host: { disk, songs }, folder, check }: Contract): Promise<void> {
	const place = folder.at('crlf.strudel');
	await disk.write(place, 'one\r\ntwo\r\nthree\r\n');
	const song = await songs.read(place);
	check('a text has one kind of line ending', song.text, 'one\ntwo\nthree\n');
	await song.edit([swap(song, 'three', '3'), swap(song, 'two', '2\r\n2')]);
	check('also after an edit that brings another', song.text, 'one\n2\n2\n3\n');
	await song.save();
	check('the file keeps the one it had', await disk.text(place), 'one\r\n2\r\n2\r\n3\r\n');
}

async function filesOfSongs({ host: { disk, songs }, folder, check }: Contract): Promise<void> {
	const [from, to] = [folder.at('from.strudel'), folder.at('to.strudel')];
	await disk.write(from, 'one\n');
	const song = await songs.read(from);
	await disk.write(from, 'two\n');
	check('an open song follows its file', [await until(() => song.text === 'two\n', LATE_MS), song.text], [true, 'two\n']);
	await disk.write(to, 'taken\n');
	check('a rename does not write over a file', [await songs.rename(from, to).catch(() => false), await disk.text(to)], [false, 'taken\n']);
	await disk.remove(to);
	check('a rename moves the file', [await songs.rename(from, to), await disk.facts(from), await disk.text(to)], [true, undefined, 'two\n']);
	check('the song is at its new place', (await songs.read(to)).text, 'two\n');
}

async function unsavedSongs({ host: { songs }, check }: Contract): Promise<void> {
	const song = await songs.create('// "Contract"\nnote("c")\n');
	check('a new song has no file', [song.unsaved, song.strudel, song.text], [true, true, '// "Contract"\nnote("c")\n']);
	check('a new song has a name for its file', song.name.endsWith('.strudel'), true);
	check('a new song is among the open ones', songs.find(song.key) === song, true);
	check('a new song takes edits', [await song.edit([swap(song, '"c"', '"d"')]), song.text], [true, '// "Contract"\nnote("d")\n']);
	check('and is still not saved', song.unsaved, true);
}

async function remembers({ host: { settings, stores }, check }: Contract): Promise<void> {
	const [group, key] = ['strdltn.faders', 'strdltn.faders.cables'];
	await settings.set(key, undefined);
	const given = settings.get<boolean>(key);
	const heard: boolean[][] = [];
	const listening = settings.onChange((touches) => void heard.push([touches(key), touches(group), touches('strdltn.stage')]));
	await settings.set(key, !given);
	check('a setting keeps its value', settings.get(key), !given);
	check('a change names its setting and the group above it', await until(() => heard.length > 0, LATE_MS) && heard[0], [true, true, false]);
	await settings.set(key, undefined);
	check('nothing goes back to the default', settings.get(key), given);
	check('a setting nobody knows gives what was asked for', settings.get('strdltn.none', 7), 7);
	listening.dispose();

	for (const [name, store] of Object.entries(stores) as [string, Stores['user']][]) {
		await store.set('contract', { list: [1, 'two'] });
		check(`the store of the ${name} keeps a value`, store.get('contract'), { list: [1, 'two'] });
		await store.set('contract', undefined);
		check(`the store of the ${name} forgets a value`, [store.get('contract'), store.get('contract', 3)], [undefined, 3]);
	}
}

async function runsActions({ host: { actions }, folder, check }: Contract): Promise<void> {
	const name = 'strdltn.contract';
	const got: unknown[] = [];
	const registered = actions.register(name, (place: Place, count: number) => {
		got.push(Place.is(place) && place.key, count);
		return count + 1;
	});
	check('an action gives back what it made', await actions.run(name, folder, 4), 5);
	check('an action gets places as places', got, [folder.key, 4]);
	check('an action is among the names', (await actions.names()).includes(name), true);
	registered.dispose();
	check('an action that is gone cannot run', await fails(actions.run(name)), true);
}

const CASES = { readsAndWrites, movesAndRemoves, finds, watches, edits, crossingEdits, lineEndings, filesOfSongs, remembers, runsActions, unsavedSongs };

export async function runContract(contract: Contract): Promise<void> {
	for (const [name, run] of Object.entries(CASES)) {
		// One case that fails to end does not hide the others.
		await run(contract).catch((error: unknown) => contract.check(`${name} runs to its end`, String((error as Error)?.stack ?? error), 'no error'));
	}
}
