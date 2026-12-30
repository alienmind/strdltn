// What the Files view of the page does with the files of the project.
import { unzipSync, zipSync } from 'fflate';
import { runCommand } from './commands';
import { applyEdit, documents, WorkspaceEdit } from './documents';
import { files, FileType, ROOT } from './files';
import { message, showInputBox } from './prompts';
import type { FileAction, Upload } from './protocol';
import { post } from './shell';
import { Uri } from './uri';

const at = (path: string) => Uri.joinPath(Uri.file(ROOT), path);
const there = (uri: Uri) => files.stat(uri).then(() => true, () => false);
const complain = message('error');

async function newOne(folder: string, kind: 'newFile' | 'newFolder'): Promise<void> {
	const isFile = kind === 'newFile';
	const name = await showInputBox({
		title: isFile ? 'New file' : 'New folder',
		value: isFile ? 'New Track.strudel' : 'songs',
		validateInput: async (value: string) => (!value.trim() ? 'It needs a name' : (await there(at(`${folder}/${value.trim()}`))) ? 'That is there already' : undefined),
	});
	if (!name) return;
	const uri = at(`${folder}/${name.trim()}`);
	if (!isFile) return files.createDirectory(uri);
	await files.writeFile(uri, new Uint8Array());
	runCommand('vscode.open', uri);
}

/** A zip is unpacked where it lands, everything else is put there as it is. */
async function upload(folder: string, list: Upload[]): Promise<void> {
	const all = list.flatMap(({ name, data }) => (/\.zip$/i.test(name) ? Object.entries(unzipSync(data)).map(([path, bytes]) => ({ name: path, data: bytes })) : [{ name, data }]));
	const taken: string[] = [];
	for (const { name } of all) if (await there(at(`${folder}/${name}`))) taken.push(name);
	if (taken.length && (await message('warning')(`Replace ${taken.length === 1 ? taken[0] : `${taken.length} files that are there already`}?`, { modal: true }, 'Replace')) !== 'Replace') return;
	for (const { name, data } of all) if (!name.endsWith('/')) await files.writeFile(at(`${folder}/${name}`), data);
}

async function rename(path: string): Promise<void> {
	const uri = at(path);
	const old = path.split('/').pop() ?? '';
	const name = await showInputBox({ title: `Rename ${old}`, value: old, validateInput: async (value: string) => (!value.trim() ? 'It needs a name' : value !== old && (await there(Uri.joinPath(uri, '..', value))) ? 'That is there already' : undefined) });
	if (!name || name === old) return;
	const edit = new WorkspaceEdit();
	edit.renameFile(uri, Uri.joinPath(uri, '..', name.trim()));
	if (!(await applyEdit(edit))) await complain(`${old} could not be renamed.`);
}

async function remove(path: string): Promise<void> {
	const folder = (await files.stat(at(path))).type === FileType.Directory;
	const answer = await message('warning')(`Delete ${path.split('/').pop()}?`, { modal: true, detail: `${folder ? 'Everything in the folder goes too. ' : ''}There is no trash here: download it first if you may want it back.` }, 'Delete');
	if (answer === 'Delete') runCommand('strdltn.web.delete', at(path));
}

function download(name: string, data: Uint8Array): void {
	post({ type: 'download', name, data: new Blob([data.slice()]) });
}

async function zip(name: string, paths: string[], from: string): Promise<void> {
	const all: Record<string, Uint8Array> = {};
	for (const path of paths) all[path.slice(from.length + 1)] = new Uint8Array(await files.readFile(Uri.file(path)));
	download(`${name}.zip`, zipSync(all, { level: 6 }));
}

async function downloadPath(path: string): Promise<void> {
	const uri = at(path);
	const name = path.split('/').pop() ?? 'strdltn';
	if ((await files.stat(uri)).type !== FileType.Directory) return download(name, await files.readFile(uri));
	await zip(name, (await files.find('**')).map((one) => one.path).filter((one) => one.startsWith(`${uri.path}/`)), uri.path);
}

export async function fileAction(request: FileAction): Promise<void> {
	await documents.saveAll();
	try {
		switch (request.action) {
			case 'open':
				return runCommand('vscode.open', at(request.path));
			case 'newFile':
			case 'newFolder':
				return await newOne(request.folder, request.action);
			case 'upload':
				return await upload(request.folder, request.files);
			case 'rename':
				return await rename(request.path);
			case 'delete':
				return await remove(request.path);
			case 'restore':
				return await files.restore(at(request.path));
			case 'download':
				return await downloadPath(request.path);
			case 'downloadAll': {
				const own = files.ownPaths();
				if (!own.length) return void message('info')('Nothing to download yet: every file is still as it came with the page.');
				return await zip('strdltn', own, ROOT);
			}
		}
	} catch (error) {
		await complain(`strdltn: ${(error as Error).message}`);
	}
}
