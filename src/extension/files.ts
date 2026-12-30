import { type Disposable, Place, project, settings, Signal } from '#host';
import { gitIgnored } from './ignored';
import { songOfAudio } from '../shared/render';
import { placeLabels } from '../shared/songFiles';
import { STRDLTN_EXCLUDE_GLOB } from '../shared/workspace';
import { listed } from './workspace';

/** Never songs: packages, the cache and temp files under `.strdltn/`, and git's own folder. */
const EXCLUDE = STRDLTN_EXCLUDE_GLOB;
/** Folders a Place is not searched in, as EXCLUDE for the workspace. */
const SKIP = new Set(['node_modules', '.strdltn', '.git']);
/** How deep and how many files a Place is searched: a Place set to a whole drive must not hang the Browser. */
const PLACE_DEPTH = 6;
const PLACE_FILES = 2000;

/** A folder of `strdltn.browser.folders`: what its group in Songs is called, and where it is. */
export interface SongPlace {
	label: string;
	uri: Place;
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
export class SongList implements Disposable {
	private songs: { path: string; uri: Place }[] = [];
	/** The renders and recordings of the songs: `.wav` and `.mp3` named after a song, beside it. */
	private audio: { path: string; uri: Place; song: string }[] = [];
	private placeList: SongPlace[] = [];
	private watchers: Disposable[] = [];
	private watched = '';
	private timer?: ReturnType<typeof setTimeout>;
	private readonly changed = new Signal<void>();
	readonly onDidChange = this.changed.on;
	private readonly config = settings.onChange((touches) => {
		if (touches('strdltn.browser.folders')) void this.refresh();
	});

	async refresh(): Promise<void> {
		const folders = project.folders;
		// Songs and audio in a folder the project's .gitignore leaves out (tmp/, dist/) are scratch, not listed.
		const ignored = await gitIgnored();
		const found = (await project.find('**/*.strudel', { without: EXCLUDE })).filter((uri) => !ignored(uri));
		// With several workspace folders the path starts with the folder's name, as in the Explorer.
		const songs = found.map((uri) => ({ path: project.label(uri, folders.length > 1), uri }));
		const known = new Set(songs.map((song) => song.uri.key));
		this.placeList = places();
		this.watch();
		for (const place of this.placeList) {
			for (const uri of await strudelFiles(place.uri)) {
				if (known.has(uri.key)) continue;
				known.add(uri.key);
				songs.push({ path: `${place.label}/${uri.path.slice(place.uri.path.replace(/\/$/, '').length + 1)}`, uri });
			}
		}
		this.songs = songs.sort((a, b) => a.path.localeCompare(b.path));
		const paths = new Set(this.songs.map((song) => song.path));
		const sounds = (await project.find('**/*.{wav,mp3,WAV,MP3}', { without: EXCLUDE })).filter((uri) => !ignored(uri));
		this.audio = sounds
			.map((uri) => {
				const path = project.label(uri, folders.length > 1);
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

	uri(path: string): Place | undefined {
		return this.songs.find((song) => song.path === path)?.uri ?? this.audio.find((audio) => audio.path === path)?.uri;
	}

	/** The path the Browser shows for a song file, if it lists it. */
	pathOf(uri: Place): string | undefined {
		return this.songs.find((song) => song.uri.key === uri.key)?.path;
	}

	/** The renders and recordings, each with the path of its song. */
	renders(): { path: string; song: string }[] {
		return this.audio.map(({ path, song }) => ({ path, song }));
	}

	/** The Places of the setting, as found at the last refresh. */
	places(): SongPlace[] {
		return this.placeList;
	}

	/**
	 * The folder a group of Songs stands for: a folder of a Place, or of the workspace (`.` is the root). With several
	 * workspace folders a group starts with the folder's name. Undefined when there is no workspace and no Place.
	 */
	folderOf(group: string | undefined): Place | undefined {
		const roots = project.folders;
		if (group && group !== '.') {
			const parts = group.split('/');
			for (const place of this.placeList) {
				const label = place.label.split('/');
				if (label.every((part, i) => parts[i] === part)) return place.uri.at(...parts.slice(label.length));
			}
			if (roots.length > 1) {
				const root = roots.find((folder) => folder.name === parts[0]);
				if (root) return root.place.at(...parts.slice(1));
			}
			if (roots[0]) return roots[0].place.at(...parts);
		}
		return roots[0]?.place ?? this.placeList[0]?.uri;
	}

	dispose(): void {
		this.config.dispose();
		this.watchers.forEach((w) => w.dispose());
		this.changed.dispose();
	}

	/** A Place outside the workspace has no watcher of the workspace: each gets one of its own. */
	private watch(): void {
		const key = this.placeList.map((place) => place.uri.key).join('|');
		if (key === this.watched) return;
		this.watched = key;
		this.watchers.forEach((w) => w.dispose());
		this.watchers = this.placeList.flatMap((place) => {
			const watcher = project.watch('**/*.strudel', place.uri);
			const soon = () => {
				clearTimeout(this.timer);
				this.timer = setTimeout(() => void this.refresh(), 300);
			};
			return [watcher, watcher.onCreate(soon), watcher.onRemove(soon)];
		});
	}
}

/** The folders of `strdltn.browser.folders`: absolute, or relative to the first workspace folder. */
function places(): SongPlace[] {
	const raw = settings.get<unknown>('strdltn.browser.folders', []);
	const wanted = (Array.isArray(raw) ? raw : []).filter((entry): entry is string => typeof entry === 'string' && !!entry.trim()).map((entry) => entry.trim());
	const root = project.folders[0]?.place;
	const resolved = wanted.flatMap((setting) => {
		const absolute = /^([A-Za-z]:[\\/]|[\\/]|~[\\/])/.test(setting);
		if (absolute) {
			const userHome = process.env.USERPROFILE ?? process.env.HOME ?? '';
			return [{ setting, uri: Place.onDisk(setting.startsWith('~') ? userHome + setting.slice(1) : setting) }];
		}
		return root ? [{ setting, uri: root.at(setting) }] : [];
	});
	const labels = placeLabels(resolved.map((place) => place.setting));
	return resolved.map((place, i) => ({ ...place, label: labels[i] ?? place.setting }));
}

/** The `.strudel` files under a folder, at most PLACE_DEPTH folders down and PLACE_FILES files. */
async function strudelFiles(folder: Place): Promise<Place[]> {
	const out: Place[] = [];
	const walk = async (dir: Place, depth: number): Promise<void> => {
		if (depth > PLACE_DEPTH || out.length >= PLACE_FILES) return;
		for (const { name, folder: isFolder } of await listed(dir)) {
			if (out.length >= PLACE_FILES) return;
			const uri = dir.at(name);
			if (isFolder) {
				if (!SKIP.has(name)) await walk(uri, depth + 1);
			} else if (name.endsWith('.strudel')) out.push(uri);
		}
	};
	await walk(folder, 0);
	return out;
}
