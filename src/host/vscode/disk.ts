import * as vscode from 'vscode';
import type { Disk, FileFacts } from '../model/model';
import type { Place } from '../model/place';
import { placeOf, uriOf } from './places';

const isFolder = (type: vscode.FileType) => (type & vscode.FileType.Directory) !== 0;

/** Only "not there" is an answer. A disk that fails is an error. */
async function unlessMissing<T>(work: Thenable<T>): Promise<T | undefined> {
	try {
		return await work;
	} catch (error) {
		if (error instanceof vscode.FileSystemError && ['FileNotFound', 'FileNotADirectory'].includes(error.code)) return undefined;
		throw error;
	}
}

export const disk: Disk = {
	read: async (file) => vscode.workspace.fs.readFile(uriOf(file)),
	text: async (file) => new TextDecoder().decode(await vscode.workspace.fs.readFile(uriOf(file))),
	write: async (file, content) => vscode.workspace.fs.writeFile(uriOf(file), typeof content === 'string' ? new TextEncoder().encode(content) : content),
	list: async (folder) => (await unlessMissing(vscode.workspace.fs.readDirectory(uriOf(folder))))?.map(([name, type]) => ({ name, folder: isFolder(type) })),
	facts: async (place): Promise<FileFacts | undefined> => {
		const stat = await unlessMissing(vscode.workspace.fs.stat(uriOf(place)));
		return stat && { folder: isFolder(stat.type), size: stat.size, written: stat.mtime };
	},
	makeFolder: async (folder) => vscode.workspace.fs.createDirectory(uriOf(folder)),
	move: async (from, to, { replace = false } = {}) => vscode.workspace.fs.rename(uriOf(from), uriOf(to), { overwrite: replace }),
	remove: async (place, { trash = false } = {}) => unlessMissing(vscode.workspace.fs.delete(uriOf(place), { recursive: true, useTrash: trash })),
	ask: async ({ title, button, endings, from, several }): Promise<Place[]> =>
		((await vscode.window.showOpenDialog({ title, openLabel: button, filters: endings, canSelectMany: several, defaultUri: from && uriOf(from) })) ?? []).map(placeOf),
	askWhere: async (suggested, endings) => {
		const uri = await vscode.window.showSaveDialog({ defaultUri: uriOf(suggested), filters: endings });
		return uri && placeOf(uri);
	},
};
