// What the Files view of the page does with the files of the project.
import { unzipSync, zipSync } from 'fflate';
import type { Place } from '../model/place';
import { documents, songs } from './documents';
import { files, ROOT } from './files';
import { clones } from './git/clones';
import { notices } from './notices';
import { here } from './project';
import type { FileAction, Upload } from './protocol';
import { post } from './shell';
import { window } from './window';

const at = (path: string) => here(path ? files.fromShown(path) : ROOT);
const there = (place: Place) => !!files.facts(place.path);
/** What is wrong with a name, for a file or a folder that would be at `place`. */
const nameProblem = (value: string, place: Place) => (!value.trim() ? 'It needs a name' : there(place) ? 'That is there already' : undefined);

async function newOne(folder: string, kind: 'newFile' | 'newFolder'): Promise<void> {
	const isFile = kind === 'newFile';
	const name = await notices.line({
		title: isFile ? 'New file' : 'New folder',
		value: isFile ? 'New Track.strudel' : 'songs',
		problem: (value) => nameProblem(value, at(folder).at(value.trim())),
	});
	if (!name) return;
	const place = at(folder).at(name.trim());
	if (!isFile) return files.makeFolder(place.path);
	await files.write(place.path, new Uint8Array());
	await window.open(place);
}

/** A zip is unpacked where it lands, everything else is put there as it is. */
async function upload(folder: string, list: Upload[]): Promise<void> {
	const all = list.flatMap(({ name, data }) => (/\.zip$/i.test(name) ? Object.entries(unzipSync(data)).map(([path, bytes]) => ({ name: path, data: bytes })) : [{ name, data }]));
	const taken = all.filter(({ name }) => there(at(folder).at(name))).map(({ name }) => name);
	if (taken.length && !(await notices.confirm({ text: `Replace ${taken.length === 1 ? taken[0] : `${taken.length} files that are there already`}?`, warning: true }, 'Replace'))) return;
	for (const { name, data } of all) if (!name.endsWith('/')) await files.write(at(folder).at(name).path, data);
}

async function rename(path: string): Promise<void> {
	const place = at(path);
	const { name: old, folder } = place;
	const name = await notices.line({ title: `Rename ${old}`, value: old, problem: (value) => (value === old ? undefined : nameProblem(value, folder.at(value.trim()))) });
	if (!name || name === old) return;
	if (!(await songs.rename(place, folder.at(name.trim())))) await notices.fail(`${old} could not be renamed.`);
}

async function remove(path: string): Promise<void> {
	const place = at(path);
	const isFolder = files.facts(place.path)?.folder;
	const unpushed = clones.unpushedBelow(place.path);
	const lost = unpushed ? `${unpushed} ${unpushed === 1 ? 'commit is' : 'commits are'} not at GitHub yet and would be lost. ` : '';
	const detail = `${lost}${isFolder ? 'Everything in the folder goes too. ' : ''}There is no trash here: download it first if you may want it back.`;
	if (!(await notices.confirm({ text: `Delete ${place.name}?`, warning: true, detail }, 'Delete'))) return;
	window.closeBelow(place);
	await files.remove(place.path);
	await clones.removed(place.path);
}

function download(name: string, data: Uint8Array): void {
	post({ type: 'download', name, data: new Blob([data.slice()]) });
}

async function zip(name: string, paths: string[], from: string): Promise<void> {
	const all: Record<string, Uint8Array> = {};
	for (const path of paths) all[path.slice(from.length + 1)] = new Uint8Array(await files.read(path));
	download(`${name}.zip`, zipSync(all, { level: 6 }));
}

/** A folder comes as a zip. */
export async function downloadPlace({ path, name }: Place): Promise<void> {
	if (!files.facts(path)?.folder) return download(name, await files.read(path));
	await zip(name || 'strdltn', files.paths().filter((one) => one.startsWith(`${path}/`)), path);
}

export async function fileAction(request: FileAction): Promise<void> {
	await documents.saveAll();
	try {
		switch (request.action) {
			case 'open':
				return await window.open(at(request.path));
			case 'newFile':
			case 'newFolder':
				return await newOne(request.folder, request.action);
			case 'upload':
				return await upload(request.folder, request.files);
			case 'rename':
				return await rename(request.path);
			case 'delete':
				return await remove(request.path);
			case 'download':
				return await downloadPlace(at(request.path));
			case 'downloadAll': {
				const own = files.ownPaths();
				if (!own.length) return void notices.tell('Nothing to download yet: every file is still as it came with the page.');
				return await zip('strdltn', own, ROOT);
			}
		}
	} catch (error) {
		await notices.fail(`strdltn: ${(error as Error).message}`);
	}
}
