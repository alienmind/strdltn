// What the host classes may ask of the place they run in, in the words of a song tool. src/host/vscode/ and src/host/web/
// each export one object per interface under the same name; `#host` is the one the build picked. A member comes in when a
// second caller needs it, not because VS Code has it.
import type { Place } from './place';
import type { Disposable, On } from './signal';

/** The settings of package.json, by their full name (`strdltn.midi.debug`). */
export interface Settings {
	get<T>(key: string): T | undefined;
	get<T>(key: string, fallback: T): T;
	/** For the user, in every project. Undefined goes back to the default. */
	set(key: string, value: unknown): Promise<void>;
	/** `touches` answers for a setting or for the start of a name: `strdltn.editor` for all below it. */
	onChange: On<(touches: string) => boolean>;
	/** Opens the page where the user changes them, at one of them or at all of the tool's. */
	show(key?: string): Promise<void>;
}

/** Named commands: the menus, the keys and the buttons run them. */
export interface Actions {
	register(name: string, run: (...args: never[]) => unknown): Disposable;
	run<T = unknown>(name: string, ...args: unknown[]): Promise<T>;
	names(): Promise<string[]>;
}

export interface Choice {
	label: string;
	description?: string;
	detail?: string;
	picked?: boolean;
	/** A line with a name between the choices below it and the ones above. It cannot be picked. */
	heading?: boolean;
}

export interface PickOptions {
	title?: string;
	/** The grey text in the empty field. */
	hint?: string;
	/** Typing also looks in `description` and `detail`. */
	searchDescription?: boolean;
}

export interface LineOptions {
	title?: string;
	prompt?: string;
	value?: string;
	hint?: string;
	/** What is wrong with the value, or nothing. */
	problem?(value: string): string | undefined;
	/** The usual answers, as buttons where the host has room for them. */
	quick?: string[];
}

export interface Task {
	/** What it does now, and how many percent were done since the last report. */
	report(text?: string, percent?: number): void;
	readonly cancelled: boolean;
	onCancel: On<void>;
}

export interface TaskOptions {
	title: string;
	cancellable?: boolean;
	/** A line in the status bar in place of a notice. */
	quiet?: boolean;
}

/** A line that is there all the time: what the song in front does. */
export interface StatusLine extends Disposable {
	/** `$(name)` in the text is an icon. `bad` colors it as an error. */
	show(what: { text: string; hint: string; bad?: boolean }): void;
	hide(): void;
}

/** What the user is told and asked. Each question gives undefined when the user leaves it. */
export interface Notices {
	tell(text: string, ...buttons: string[]): Promise<string | undefined>;
	warn(text: string, ...buttons: string[]): Promise<string | undefined>;
	fail(text: string, ...buttons: string[]): Promise<string | undefined>;
	/** Nothing goes on until the user answers. */
	confirm(question: { text: string; detail?: string; warning?: boolean }, ...buttons: string[]): Promise<string | undefined>;
	/** A line that goes by itself, or when it is disposed. */
	hint(text: string, ms: number): Disposable;
	pick<T extends Choice>(choices: readonly T[], options?: PickOptions): Promise<T | undefined>;
	pickMany<T extends Choice>(choices: readonly T[], options?: PickOptions): Promise<T[] | undefined>;
	line(options: LineOptions): Promise<string | undefined>;
	/** The line of the tool. A click runs the action. */
	status(action: string): StatusLine;
	during<T>(options: TaskOptions, run: (task: Task) => Promise<T>): Promise<T>;
}

/** The Output: what the tool did, for a report of a problem. */
export interface Log extends Disposable {
	line(text: string): void;
	show(): void;
}

/** The computer around the tool. */
export interface Desk {
	copy(text: string): Promise<void>;
	/** Opens an address in the browser. */
	browse(address: string): Promise<boolean>;
	/** Shows the user where a file is, in the files of the project or, with `outside`, where the computer keeps it. */
	showFile(file: Place, options?: { outside?: boolean }): Promise<void>;
	/** There is no folder to show outside the tool: `outside` gives the user a copy of the file. */
	readonly downloads?: boolean;
	/** Opens the place where a set of settings and views is imported. */
	profiles(): Promise<void>;
	/** Fetches sounds from the network for a time without one. Only where the tool keeps them itself. */
	keepOffline?(urls: readonly string[], label: string): Promise<void>;
	/** For a report of a problem, and for what only works near the user's devices. */
	readonly about: { app: string; host: string; version: string; ui: 'Desktop' | 'Web'; remote?: string };
}

/** Small values kept between visits. */
export interface Store {
	get<T>(key: string): T | undefined;
	get<T>(key: string, fallback: T): T;
	set(key: string, value: unknown): Promise<void>;
}

export interface Stores {
	readonly user: Store;
	readonly project: Store;
}

export interface Entry {
	name: string;
	folder: boolean;
}

export interface FileFacts {
	folder: boolean;
	size: number;
	/** When it was written last, in ms. */
	written: number;
}

/** The files, wherever a place is. What is not there makes `read` and `move` fail; `list` and `facts` say it. */
export interface Disk {
	read(file: Place): Promise<Uint8Array>;
	text(file: Place): Promise<string>;
	/** Makes the folders above it too. */
	write(file: Place, content: Uint8Array | string): Promise<void>;
	/** Undefined when there is no such folder. */
	list(folder: Place): Promise<Entry[] | undefined>;
	/** Undefined when nothing is there. */
	facts(place: Place): Promise<FileFacts | undefined>;
	makeFolder(folder: Place): Promise<void>;
	move(from: Place, to: Place, options?: { replace?: boolean }): Promise<void>;
	/** A folder goes with all that is in it. What is gone already is no error. */
	remove(place: Place, options?: { trash?: boolean }): Promise<void>;
	/** The files the user picks, or none. */
	ask(options: AskFiles): Promise<Place[]>;
	/** Where the user wants a new file. */
	askWhere(suggested: Place, endings: FileEndings): Promise<Place | undefined>;
}

/** The kinds of files of a dialog, by the name the user reads: `{ 'MIDI files': ['mid'] }`. */
export type FileEndings = Record<string, string[]>;

export interface AskFiles {
	title?: string;
	/** What the button says. */
	button?: string;
	endings: FileEndings;
	from?: Place;
	several?: boolean;
}

export interface Folder {
	name: string;
	place: Place;
}

export interface Watcher extends Disposable {
	onCreate: On<Place>;
	onChange: On<Place>;
	onRemove: On<Place>;
}

/** The folders the user has open. */
export interface Project {
	readonly folders: readonly Folder[];
	onFolders: On<void>;
	/** The one a file is in. */
	folderOf(place: Place): Place | undefined;
	/** How the user reads the path of a file: from its folder, or whole outside of them. */
	label(place: Place, withFolder?: boolean): string;
	/** Files by a glob, from the start of each folder. */
	find(glob: string, options?: { without?: string; most?: number }): Promise<Place[]>;
	/** In every folder, or below `folder`, which may be outside of them. */
	watch(glob: string, folder?: Place): Watcher;
}

/** The places of the tool itself. */
export interface Home {
	readonly version: string;
	/** `development` and `test`: started from the sources. */
	readonly mode: 'production' | 'development' | 'test';
	/** What the build made, as it was installed. */
	readonly tool: Place;
	/** Its own files between visits, for every project. */
	readonly kept: Place;
	/** The same for the project that is open. */
	readonly keptHere: Place | undefined;
}
