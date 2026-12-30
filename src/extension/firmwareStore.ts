import type { Log } from '#host';
import * as vscode from 'vscode';
import { storeFileName, storeNameOf } from '../shared/firmware';
import { strdltnSegments } from '../shared/workspace';
import { ensureStrdltnDir } from './workspace';

/** A firmware id as a folder name: what `vibefm1:<id>` allows, nothing that leaves the folder. */
const ID = /^[A-Za-z0-9._-]+$/;

/**
 * What VIBE firmwares store with `vibe_host_store` (their saved patterns, sounds and settings), kept in
 * `.strdltn/firmware-store/<id>/` of the song's workspace folder, one file per stored name (`storeFileName`). A
 * firmware gets its files back when it starts in any song of that folder. Without a workspace folder nothing is kept:
 * the firmware stores into memory for the session, as before. `.strdltn/.gitignore` says `*`, so git never sees them.
 */
export class FirmwareStore {
	/** What was read and written in this session, for the integration test. */
	readonly reads: { id: string; files: string[] }[] = [];
	readonly writes: { id: string; name: string; bytes: number | null }[] = [];

	constructor(private readonly output: Log) {}

	/** `<workspace>/.strdltn/firmware-store/<id>/` for a song, or undefined outside a workspace folder. */
	folder(song: vscode.Uri, id: string): vscode.Uri | undefined {
		const workspace = vscode.workspace.getWorkspaceFolder(song)?.uri ?? vscode.workspace.workspaceFolders?.[0]?.uri;
		if (!workspace || !ID.test(id) || /^\.+$/.test(id)) return undefined;
		return vscode.Uri.joinPath(workspace, ...strdltnSegments('firmware-store', id.toLowerCase()));
	}

	async read(song: vscode.Uri, id: string): Promise<Record<string, Uint8Array>> {
		const folder = this.folder(song, id);
		const files: Record<string, Uint8Array> = {};
		if (!folder) return files;
		let entries: [string, vscode.FileType][] = [];
		try {
			entries = await vscode.workspace.fs.readDirectory(folder);
		} catch {
			// Never stored anything.
		}
		for (const [file, type] of entries) {
			const name = storeNameOf(file);
			if (!(type & vscode.FileType.File) || name === undefined) continue;
			files[name] = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder, file));
		}
		this.reads.push({ id, files: Object.keys(files) });
		return files;
	}

	async write(song: vscode.Uri, id: string, name: string, data: Uint8Array | null): Promise<void> {
		const folder = this.folder(song, id);
		this.writes.push({ id, name, bytes: data ? data.byteLength : null });
		if (!folder) return;
		const file = vscode.Uri.joinPath(folder, storeFileName(name));
		try {
			if (data) {
				const workspace = vscode.Uri.joinPath(folder, '..', '..', '..');
				await ensureStrdltnDir(workspace, 'firmware-store', id.toLowerCase());
				await vscode.workspace.fs.writeFile(file, data);
			} else await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		} catch (error) {
			this.output.line(`[firmware] ${id}: could not keep "${name}" (${(error as Error).message})`);
		}
	}
}
