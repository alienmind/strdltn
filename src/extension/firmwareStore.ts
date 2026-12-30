import { disk, type Log, type Place, project } from '#host';
import { storeFileName, storeNameOf } from '../shared/firmware';
import { strdltnSegments } from '../shared/workspace';
import { ensureStrdltnDir, listed } from './workspace';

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
	folder(song: Place, id: string): Place | undefined {
		const workspace = project.folderOf(song) ?? project.folders[0]?.place;
		if (!workspace || !ID.test(id) || /^\.+$/.test(id)) return undefined;
		return workspace.at(...strdltnSegments('firmware-store', id.toLowerCase()));
	}

	async read(song: Place, id: string): Promise<Record<string, Uint8Array>> {
		const folder = this.folder(song, id);
		const files: Record<string, Uint8Array> = {};
		if (!folder) return files;
		for (const { name: file, folder: isFolder } of await listed(folder)) {
			const name = storeNameOf(file);
			if (isFolder || name === undefined) continue;
			files[name] = await disk.read(folder.at(file));
		}
		this.reads.push({ id, files: Object.keys(files) });
		return files;
	}

	async write(song: Place, id: string, name: string, data: Uint8Array | null): Promise<void> {
		const folder = this.folder(song, id);
		this.writes.push({ id, name, bytes: data ? data.byteLength : null });
		if (!folder) return;
		const file = folder.at(storeFileName(name));
		try {
			if (data) {
				const workspace = folder.at('..', '..', '..');
				await ensureStrdltnDir(workspace, 'firmware-store', id.toLowerCase());
				await disk.write(file, data);
			} else await disk.remove(file).then(undefined, () => undefined);
		} catch (error) {
			this.output.line(`[firmware] ${id}: could not keep "${name}" (${(error as Error).message})`);
		}
	}
}
