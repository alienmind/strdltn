import { gitIgnored } from './ignored';
import * as vscode from 'vscode';
import { songOfAudio } from '../shared/render';
import { placeLabels } from '../shared/songFiles';
import { STRDLTN_EXCLUDE_GLOB } from '../shared/workspace';

/** Never songs: packages, the cache and temp files under `.strdltn/`, and git's own folder. */
const EXCLUDE = STRDLTN_EXCLUDE_GLOB;
/** Folders a Place is not searched in, as EXCLUDE for the workspace. */
const SKIP = new Set(['node_modules', '.strdltn', '.git']);
/** How deep and how many files a Place is searched: a Place set to a whole drive must not hang the Browser. */
const PLACE_DEPTH = 6;
const PLACE_FILES = 2000;

/** A folder of `strdltn.browser.folders`: what its group in Songs is called, and where it is. */
export interface Place {
	label: string;
	uri: vscode.Uri;
	/** As the setting writes it. */
	setting: string;
}

/**
 * The songs of the workspace: every `.strudel` file. The Browser shows them in its Songs
 * category, under their folders, and a click opens one the way the Explorer would.
 *
 * Places (`strdltn.browser.folders`, #5) add folders outside the workspace, or inside it where the search does not
 * look (`.strdltn/`): their songs show under the Place's name. A song a Place shares with the workspace shows once,
 * under its workspace folder.
 */
export class SongList implements vscode.Disposable {
	private songs: { path: string; uri: vscode.Uri }[] = [];
	/** The renders and recordings of the songs: `.wav` and `.mp3` named after a song, beside it. */
	private audio: { path: string; uri: vscode.Uri; song: string }[] = [];
	private placeList: Place[] = [];
	private watchers: vscode.Disposable[] = [];
	private watched = '';
	private timer?: ReturnType<typeof setTimeout>;
	private readonly changed = new vscode.EventEmitter<void>();
	readonly onDidChange = this.changed.event;
	private readonly config = vscode.workspace.onDidChangeConfiguration((event) => {
		if (event.affectsConfiguration('strdltn.browser.folders')) void this.refresh();
	});

	async refresh(): Promise<void> {
		const folders = vscode.workspace.workspaceFolders ?? [];
		// Songs and audio in a folder the project's .gitignore leaves out (tmp/, dist/) are scratch, not listed.
		const ignored = await gitIgnored();
		const found = (await vscode.workspace.findFiles('**/*.strudel', EXCLUDE)).filter((uri) => !ignored(uri));
		// With several workspace folders the path starts with the folder's name, as in the Explorer.
		const songs = found.map((uri) => ({ path: vscode.workspace.asRelativePath(uri, folders.length > 1), uri }));
		const known = new Set(songs.map((song) => song.uri.toString()));
		this.placeList = places();
		this.watch();
		for (const place of this.placeList) {
			for (const uri of await strudelFiles(place.uri)) {
				if (known.has(uri.toString())) continue;
				known.add(uri.toString());
				songs.push({ path: `${place.label}/${uri.path.slice(place.uri.path.replace(/\/$/, '').length + 1)}`, uri });
			}
		}
		this.songs = songs.sort((a, b) => a.path.localeCompare(b.path));
		const paths = new Set(this.songs.map((song) => song.path));
		const sounds = (await vscode.workspace.findFiles('**/*.{wav,mp3,WAV,MP3}', EXCLUDE)).filter((uri) => !ignored(uri));
		this.audio = sounds
			.map((uri) => {
				const path = vscode.workspace.asRelativePath(uri, folders.length > 1);
				const song = songOfAudio(path, paths);
				return song ? { path, uri, song } : undefined;
			})
			.filter((entry) => !!entry)
			.sort((a, b) => a.path.localeCompare(b.path));
		this.changed.fire();
	}

	/** Every song, as a path from the workspace folder (or from its Place, starting with the Place's name). */
	all(): string[] {
		return this.songs.map((song) => song.path);
	}

	uri(path: string): vscode.Uri | undefined {
		return this.songs.find((song) => song.path === path)?.uri ?? this.audio.find((audio) => audio.path === path)?.uri;
	}

	/** The path the Browser shows for a song file, if it lists it. */
	pathOf(uri: vscode.Uri): string | undefined {
		return this.songs.find((song) => song.uri.toString() === uri.toString())?.path;
	}

	/** The renders and recordings, each with the path of its song. */
	renders(): { path: string; song: string }[] {
		return this.audio.map(({ path, song }) => ({ path, song }));
	}

	/** The Places of the setting, as found at the last refresh. */
	places(): Place[] {
		return this.placeList;
	}

	/**
	 * The folder a group of Songs stands for: a folder of a Place, or of the workspace (`.` is the root). With several
	 * workspace folders a group starts with the folder's name. Undefined when there is no workspace and no Place.
	 */
	folderOf(group: string | undefined): vscode.Uri | undefined {
		const roots = vscode.workspace.workspaceFolders ?? [];
		if (group && group !== '.') {
			const parts = group.split('/');
			for (const place of this.placeList) {
				const label = place.label.split('/');
				if (label.every((part, i) => parts[i] === part)) return vscode.Uri.joinPath(place.uri, ...parts.slice(label.length));
			}
			if (roots.length > 1) {
				const root = roots.find((folder) => folder.name === parts[0]);
				if (root) return vscode.Uri.joinPath(root.uri, ...parts.slice(1));
			}
			if (roots[0]) return vscode.Uri.joinPath(roots[0].uri, ...parts);
		}
		return roots[0]?.uri ?? this.placeList[0]?.uri;
	}

	dispose(): void {
		this.config.dispose();
		this.watchers.forEach((w) => w.dispose());
		this.changed.dispose();
	}

	/** A Place outside the workspace has no watcher of the workspace: each gets one of its own. */
	private watch(): void {
		const key = this.placeList.map((place) => place.uri.toString()).join('|');
		if (key === this.watched) return;
		this.watched = key;
		this.watchers.forEach((w) => w.dispose());
		this.watchers = this.placeList.flatMap((place) => {
			const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(place.uri, '**/*.strudel'), false, true, false);
			const soon = () => {
				clearTimeout(this.timer);
				this.timer = setTimeout(() => void this.refresh(), 300);
			};
			return [watcher, watcher.onDidCreate(soon), watcher.onDidDelete(soon)];
		});
	}
}

/** The folders of `strdltn.browser.folders`: absolute, or relative to the first workspace folder. */
function places(): Place[] {
	const raw = vscode.workspace.getConfiguration('strdltn').get<unknown>('browser.folders', []);
	const settings = (Array.isArray(raw) ? raw : []).filter((entry): entry is string => typeof entry === 'string' && !!entry.trim()).map((entry) => entry.trim());
	const root = vscode.workspace.workspaceFolders?.[0]?.uri;
	const resolved = settings.flatMap((setting) => {
		const absolute = /^([A-Za-z]:[\\/]|[\\/]|~[\\/])/.test(setting);
		if (absolute) {
			const home = process.env.USERPROFILE ?? process.env.HOME ?? '';
			return [{ setting, uri: vscode.Uri.file(setting.startsWith('~') ? home + setting.slice(1) : setting) }];
		}
		return root ? [{ setting, uri: vscode.Uri.joinPath(root, setting) }] : [];
	});
	const labels = placeLabels(resolved.map((place) => place.setting));
	return resolved.map((place, i) => ({ ...place, label: labels[i] ?? place.setting }));
}

/** The `.strudel` files under a folder, at most PLACE_DEPTH folders down and PLACE_FILES files. */
async function strudelFiles(folder: vscode.Uri): Promise<vscode.Uri[]> {
	const out: vscode.Uri[] = [];
	const walk = async (dir: vscode.Uri, depth: number): Promise<void> => {
		if (depth > PLACE_DEPTH || out.length >= PLACE_FILES) return;
		let entries: [string, vscode.FileType][] = [];
		try {
			entries = await vscode.workspace.fs.readDirectory(dir);
		} catch {
			return;
		}
		for (const [name, type] of entries) {
			if (out.length >= PLACE_FILES) return;
			const uri = vscode.Uri.joinPath(dir, name);
			if (type & vscode.FileType.Directory) {
				if (!SKIP.has(name)) await walk(uri, depth + 1);
			} else if (name.endsWith('.strudel')) out.push(uri);
		}
	};
	await walk(folder, 0);
	return out;
}
