// A step of the integration test: a sample pack imported in the Browser, from the files dropped on its page to a song that
// plays them. The sounds are made here.
import { zipSync } from 'fflate';
import * as vscode from 'vscode';
import { type Ctx, EDITOR } from './context';
import { gesture, lookUntil } from './gesture';
import { toneWav as wav } from './toneWav';

const PACK = 'zzkit';
const base64 = (data: Uint8Array) => Buffer.from(data).toString('base64');

/** The host's side: what it refuses, and an import that is taken back. */
async function hostAnswers(t: Ctx, samples: vscode.Uri): Promise<void> {
	const { api, expect, expectTrue, exists } = t;
	const sound = vscode.Uri.joinPath(samples, `${PACK}_bd`, '0000_Kick.wav');
	const write = (to: string) => api.packImport({ type: 'packWrite', id: 2, pack: PACK, to, data: wav(60) });
	await api.packImport({ type: 'packLook', id: 1, pack: PACK, sizes: [] });
	expectTrue('IMPORT1', 'a path out of the pack is refused', (await write(`${PACK}_bd/../../zz-out.wav`)).error && (await write('../zz-out.wav')).error);
	expectTrue('IMPORT1', 'the name of a drum machine is refused', (await api.packImport({ type: 'packLook', id: 3, pack: 'tr909', sizes: [] })).error);
	expect('IMPORT1', 'a file is written', [(await write(`${PACK}_bd/0000_Kick.wav`)).error, await exists(sound)], [undefined, true]);
	expectTrue('IMPORT1', 'and never over another', (await write(`${PACK}_bd/0000_Kick.wav`)).error);
	await api.packImport({ type: 'packUndo', id: 4 });
	expect('IMPORT1', 'a cancel leaves no file and no folder', await exists(vscode.Uri.joinPath(samples, `${PACK}_bd`)), false);
}

/** The folder of the first category once the sheet is ready with a pack of this name, or what it says instead. */
async function groupNamed(t: Ctx, pack: string): Promise<string | undefined> {
	const shown = await lookUntil(t, '.pack-import[data-phase="ready"] .pack-fold .word', (read) => !!read.read?.elements[0]?.text.startsWith(pack), 10000);
	return shown.read?.elements[0]?.text;
}

/** The page's side: files dropped on the Browser, the sheet, Import. */
async function byDrop(t: Ctx): Promise<void> {
	const { expect, expectTrue, shot } = t;
	await vscode.commands.executeCommand('strdltn.importPack');
	const files = [
		{ name: 'Kick Deep.wav', base64: base64(wav(60)) },
		{ name: 'Snare Hard.wav', base64: base64(wav(200)) },
		{ name: 'Closed Hat.wav', base64: base64(wav(900)) },
	];
	const start = await lookUntil(t, '.pack-choose button', (read) => (read.read?.count ?? 0) > 0);
	expectTrue('IMPORT2', 'the command shows the import', start.read?.count);
	await shot('pack-import-start');
	const ready = { read: { selector: '.pack-import[data-phase="ready"] .pack-group', all: true }, until: (g: { read?: { count: number } }) => g.read?.count === 3, ms: 10000 };
	const sorted = await gesture(t, '.pack-import', [{ drop: files }], ready);
	expectTrue('IMPORT2', 'files dropped on the Browser are sorted', sorted.read?.count === 3);
	// The pack has no name of its own: a few files have no folder.
	const field = '.pack-import input[type="text"]';
	// Keys go to the page with the focus, and the command left it in the song.
	await vscode.commands.executeCommand('strdltn.browser.focus');
	t.steps.packImportField = await gesture(t, field, [{ click: true }], { read: { selector: `${field}:focus` }, until: (g) => (g.read?.count ?? 0) > 0 });
	await gesture(t, field, [{ key: 'End' }, ...Array.from('pack', () => ({ key: 'Backspace' })), { type: 'zzname' }]);
	const named = await groupNamed(t, 'zzname');
	expect('IMPORT2', 'the name typed is the name of the pack', named, 'zzname_bd');
	await shot('pack-import-sorted');
	// A zip has the name of its file.
	const zip = zipSync(Object.fromEntries(files.map(({ name, base64: data }) => [name, new Uint8Array(Buffer.from(data, 'base64'))])));
	await gesture(t, '.pack-import', [{ drop: [{ name: `${PACK}.zip`, base64: base64(zip) }] }]);
	expect('IMPORT2', 'a zip dropped gives the pack its name', await groupNamed(t, PACK), `${PACK}_bd`);
	const done = await gesture(t, '.pack-foot .primary', [{ click: true }], { read: { selector: '.pack-import[data-phase="done"]' }, until: (g) => (g.read?.count ?? 0) > 0, ms: 20000 });
	t.steps.packImportDone = done.read?.elements[0]?.text;
	expectTrue('IMPORT2', 'Import copies them', done.read?.count);
	await shot('pack-import-done');
}

export async function runPackImport(t: Ctx): Promise<void> {
	const { api, folder, expect, expectTrue, until, has, started, save } = t;
	const samples = vscode.Uri.joinPath(folder, 'samples');
	const list = vscode.Uri.joinPath(samples, 'strudel.json');
	const listBefore = await vscode.workspace.fs.readFile(list);
	const song = vscode.Uri.joinPath(folder, 'zz-pack-import.strudel');
	const folders = ['bd', 'sd', 'hh'].map((name) => `${PACK}_${name}`);
	try {
		await vscode.workspace.fs.writeFile(song, new TextEncoder().encode(`$: s("bd sd hh").bank("${PACK}")\n`));
		await vscode.commands.executeCommand('vscode.openWith', song, EDITOR);
		await hostAnswers(t, samples);
		if (t.shots) {
			await byDrop(t);
			const names = Object.keys(JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(list))) as object);
			expect('IMPORT3', 'strudel.json has the new sounds beside the old ones', [...folders, 'blip', 'sos-vocals'].filter((name) => !names.includes(name)), []);
			expectTrue('IMPORT3', 'the Browser lists the sounds', await until(() => folders.every((name) => api.sounds().some((sound) => sound.name === name && sound.tag === 'local')), 20000));
			expectTrue('IMPORT3', 'and the pack as a kit under Drums', await until(() => api.browserFind({ category: 'drums', query: PACK }).length >= 3, 10000));
			// The name of the group is only for the report: how a kit's name is written is the catalog's own test.
			t.steps.packImportGroups = api.browserGroups('drums').filter((name) => name.toLowerCase().includes(PACK));
			await vscode.commands.executeCommand('vscode.openWith', song, EDITOR);
			await vscode.commands.executeCommand('strdltn.play');
			expectTrue('IMPORT3', 'a song plays it as a bank', await until(() => started(song), 20000));
			await t.evaluation();
			expect('IMPORT3', 'with every sound found', has('editor', song, `sound ${PACK}`), false);
			await vscode.commands.executeCommand('strdltn.stop');
		}
	} finally {
		await t.closeTabs(song);
		for (const name of folders) await vscode.workspace.fs.delete(vscode.Uri.joinPath(samples, name), { recursive: true }).then(undefined, () => undefined);
		await vscode.workspace.fs.writeFile(list, listBefore);
		await vscode.workspace.fs.delete(song).then(undefined, () => undefined);
	}
	save();
}
