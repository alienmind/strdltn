// What the page of a song loads from the workspace: the samples and firmware folders nearest to the song, the remote
// packs it names with their cached copies, and the cached firmwares. The page reaches a file by an address the host
// gives it; `PageAddresses` makes that address, so a page served outside a webview (a browser page) can get its own.
import { settings } from '#host';
import * as vscode from 'vscode';
import { findFirmwareUrls, type FirmwareCacheMap } from '../shared/firmware';
import { findPackSources, type PackInfo } from '../shared/packs';
import type { FirmwareInfo, SampleMap, ToWebview } from '../shared/protocol';
import { STRDLTN_DIR } from '../shared/workspace';
import { type FirmwareCache, scanFirmware } from './firmware';
import type { PackCache } from './packs';
import { scanSamples } from './samples';

/** Turns a file of the workspace into an address the page can load. A webview is one. */
export type PageAddresses = Pick<vscode.Webview, 'asWebviewUri'>;

export interface PageResourcesDeps {
	document: vscode.TextDocument;
	addresses: PageAddresses;
	packs: PackCache;
	firmwareCache: FirmwareCache;
	post(message: ToWebview): void;
	ready(): boolean;
}

/** The name of the samples or the firmware folder, by its setting. */
const folderName = (kind: 'samples' | 'firmware'): string => settings.get<string>(`strdltn.${kind}Folder`, kind);

/**
 * The folders a song's page may load files from: every samples and firmware folder `nearestFolder` could pick for the
 * song, whether it exists yet or not, and `.strdltn/` with the cached packs. Not the whole workspace: a song is a
 * program that can also send what it reads anywhere, and the workspace may hold more than music.
 */
export function songRoots(song: vscode.Uri): vscode.Uri[] {
	const names = [folderName('samples'), folderName('firmware')];
	const root = vscode.workspace.getWorkspaceFolder(song)?.uri;
	const roots = root ? [vscode.Uri.joinPath(root, STRDLTN_DIR)] : [];
	for (const folder of foldersUp(song, root)) roots.push(...names.map((name) => vscode.Uri.joinPath(folder, name)));
	return roots;
}

/** The folder of the song and its parents, up to the workspace root. Only its own folder outside a workspace. */
function foldersUp(song: vscode.Uri, root: vscode.Uri | undefined): vscode.Uri[] {
	const folders: vscode.Uri[] = [];
	for (let folder = vscode.Uri.joinPath(song, '..'); ; ) {
		folders.push(folder);
		const parent = vscode.Uri.joinPath(folder, '..');
		if (!root || folder.toString() === root.toString() || parent.toString() === folder.toString()) return folders;
		folder = parent;
	}
}

export class PageResources {
	private packsTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly deps: PageResourcesDeps) {}

	async samples(): Promise<SampleMap> {
		return scanSamples(await this.samplesFolder(), this.deps.addresses);
	}

	async firmware(): Promise<FirmwareInfo[]> {
		return scanFirmware(await this.firmwareFolder(), this.deps.addresses);
	}

	/** After an edit, wait until the typing stops. A half typed `samples('github:...` is not a pack. */
	sendSoon(): void {
		clearTimeout(this.packsTimer);
		this.packsTimer = setTimeout(() => {
			void this.sendPacks();
			void this.sendFirmwareCache();
		}, 1500);
	}

	dispose(): void {
		clearTimeout(this.packsTimer);
	}

	/**
	 * Tells the webview which remote packs the song loads, with the cached copy of the
	 * ones we have, and starts the download of the others. The webview registers them at
	 * once, so their sounds are in the Sounds view before the song has played.
	 */
	async sendPacks(download = true): Promise<void> {
		if (!this.deps.ready() || !vscode.workspace.getWorkspaceFolder(this.deps.document.uri)) return;
		this.deps.post({ type: 'packs', packs: await this.packInfos(download) });
	}

	/** The remote packs the song loads, with the cached copy of the ones we have; starts the download of the others. */
	async packInfos(download = true): Promise<PackInfo[]> {
		const { document, packs: cache, addresses } = this.deps;
		const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri;
		if (!folder) return [];
		const sources = findPackSources(document.getText());
		const packs = await Promise.all(sources.map((source) => cache.info(source, folder, addresses)));
		if (download) for (const pack of packs) if (!pack.cached) void cache.ensure(pack.source, folder);
		return packs;
	}

	/**
	 * Tells the webview which firmware addresses of the song are cached, with the URL of each copy, and starts the
	 * download of the others. The webview loads a cached one from the copy and the rest from the network.
	 */
	async sendFirmwareCache(): Promise<void> {
		if (!this.deps.ready() || !vscode.workspace.getWorkspaceFolder(this.deps.document.uri)) return;
		this.deps.post({ type: 'firmwareCache', map: await this.firmwareCacheMap() });
	}

	/** The firmware addresses of the song that are cached, with the address of each copy; starts the download of the others. */
	async firmwareCacheMap(): Promise<FirmwareCacheMap> {
		const { document, firmwareCache, addresses } = this.deps;
		const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri;
		const map: FirmwareCacheMap = {};
		if (!folder) return map;
		for (const url of findFirmwareUrls(document.getText())) {
			const cached = await firmwareCache.cached(url, folder, addresses);
			if (cached) map[url] = cached;
			else void firmwareCache.ensure(url, folder);
		}
		return map;
	}

	/**
	 * The samples folder nearest to the file: beside it, or in a parent folder, up to
	 * the workspace root. A song in a subfolder of a bigger repo then still finds the
	 * samples that belong to it.
	 */
	private samplesFolder(): Promise<vscode.Uri> {
		return this.nearestFolder(folderName('samples'));
	}

	/** The firmware folder nearest to the file, found the same way as the samples. */
	private firmwareFolder(): Promise<vscode.Uri> {
		return this.nearestFolder(folderName('firmware'));
	}

	private async nearestFolder(name: string): Promise<vscode.Uri> {
		const song = this.deps.document.uri;
		const candidates = foldersUp(song, vscode.workspace.getWorkspaceFolder(song)?.uri).map((folder) => vscode.Uri.joinPath(folder, name));
		for (const candidate of candidates) {
			try {
				const stat = await vscode.workspace.fs.stat(candidate);
				if (stat.type & vscode.FileType.Directory) return candidate;
			} catch {
				// Not here, look one folder up.
			}
		}
		return candidates[candidates.length - 1] ?? song;
	}
}
