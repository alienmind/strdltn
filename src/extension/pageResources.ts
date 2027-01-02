// What the page of a song loads from the workspace: the samples and firmware folders nearest to the song, the remote
// packs it names with their cached copies, and the cached firmwares. The page reaches a file by an address the host
// gives it; `PageAddresses` makes that address, so a page served outside a webview (a browser page) can get its own.
import { disk, type Page, type Place, project, settings, type Song } from '#host';
import { findFirmwareUrls, type FirmwareCacheMap } from '../shared/firmware';
import { findPackSources, type PackInfo } from '../shared/packs';
import type { FirmwareInfo, SampleMap, ToWebview } from '../shared/protocol';
import { STRDLTN_DIR } from '../shared/workspace';
import { homeOf, workFolder } from './workspace';
import { type FirmwareCache, installedFolder, scanFirmware } from './firmware';
import type { PackCache } from './packs';
import { scanSamples } from './samples';

/** Turns a file of the workspace into an address the page can load. A page is one. */
export type PageAddresses = Pick<Page, 'address'>;

export interface PageResourcesDeps {
	document: Song;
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
export function songRoots(song: Song): Place[] {
	const names = [folderName('samples'), folderName('firmware')];
	const roots = [homeOf(song.place).at(STRDLTN_DIR)];
	for (const folder of foldersUp(song)) roots.push(...names.map((name) => folder.at(name)));
	return roots;
}

/** The folder of the song and its parents, up to the workspace root. Only its own folder outside a workspace. */
function foldersUp({ place, unsaved }: Song): Place[] {
	if (unsaved) return [homeOf(place)];
	const root = project.folderOf(place);
	const folders: Place[] = [];
	for (let folder = place.folder; ; ) {
		folders.push(folder);
		const parent = folder.folder;
		if (!root || folder.key === root.toString() || parent.toString() === folder.key) return folders;
		folder = parent;
	}
}

/**
 * The folder named `name` nearest to the song: beside it, or in a parent folder, up to the workspace root. A song in a
 * subfolder of a bigger repo then still finds the samples that belong to it.
 */
async function nearestFolder(song: Song, name: string): Promise<Place> {
	const candidates = foldersUp(song).map((folder) => folder.at(name));
	// One that does not open counts as not there: look one folder up.
	for (const candidate of candidates) if ((await disk.facts(candidate).catch(() => undefined))?.folder) return candidate;
	return candidates[candidates.length - 1] ?? song.place;
}

export const samplesFolderOf = (song: Song): Promise<Place> => nearestFolder(song, folderName('samples'));
/** The same while no song may be open: then the one of the project. */
export const samplesFolder = async (song: Song | undefined): Promise<Place> => (song ? samplesFolderOf(song) : workFolder().at(folderName('samples')));

export class PageResources {
	private packsTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly deps: PageResourcesDeps) {}

	async samples(): Promise<SampleMap> {
		return scanSamples(await samplesFolderOf(this.deps.document), this.deps.addresses);
	}

	async firmware(): Promise<FirmwareInfo[]> {
		const [own, installed] = await Promise.all([this.firmwareFolder(), installedFolder()].map(async (folder) => scanFirmware(await folder, this.deps.addresses)));
		const ids = new Set(own!.map(({ id }) => id));
		// The project's firmware plays when the user has one of the same id installed too.
		return [...own!, ...installed!.filter(({ id }) => !ids.has(id))];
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
		if (!this.deps.ready()) return;
		this.deps.post({ type: 'packs', packs: await this.packInfos(download) });
	}

	/** The remote packs the song loads, with the cached copy of the ones we have; starts the download of the others. */
	async packInfos(download = true): Promise<PackInfo[]> {
		const { document, packs: cache, addresses } = this.deps;
		const folder = homeOf(document.place);
		const sources = findPackSources(document.text);
		const packs = await Promise.all(sources.map((source) => cache.info(source, folder, addresses)));
		if (download) for (const pack of packs) if (!pack.cached) void cache.ensure(pack.source, folder);
		return packs;
	}

	/**
	 * Tells the webview which firmware addresses of the song are cached, with the URL of each copy, and starts the
	 * download of the others. The webview loads a cached one from the copy and the rest from the network.
	 */
	async sendFirmwareCache(): Promise<void> {
		if (!this.deps.ready()) return;
		this.deps.post({ type: 'firmwareCache', map: await this.firmwareCacheMap() });
	}

	/** The firmware addresses of the song that are cached, with the address of each copy; starts the download of the others. */
	async firmwareCacheMap(): Promise<FirmwareCacheMap> {
		const { document, firmwareCache, addresses } = this.deps;
		const folder = homeOf(document.place);
		const map: FirmwareCacheMap = {};
		for (const url of findFirmwareUrls(document.text)) {
			const cached = await firmwareCache.cached(url, folder, addresses);
			if (cached) map[url] = cached;
			else void firmwareCache.ensure(url, folder);
		}
		return map;
	}

	/** The firmware folder nearest to the file, found the same way as the samples. */
	private firmwareFolder(): Promise<Place> {
		return nearestFolder(this.deps.document, folderName('firmware'));
	}
}
