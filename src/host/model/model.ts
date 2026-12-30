// What the host classes may ask of the place they run in, in the words of a song tool. src/host/vscode/ and src/host/web/
// each export one object per interface under the same name; `#host` is the one the build picked. A member comes in when a
// second caller needs it, not because VS Code has it.
import type { Disposable, On } from './signal';

/** The settings of package.json, by their full name (`strdltn.midi.debug`). */
export interface Settings {
	get<T>(key: string): T | undefined;
	get<T>(key: string, fallback: T): T;
	/** For the user, in every project. Undefined goes back to the default. */
	set(key: string, value: unknown): Promise<void>;
	/** `touches` answers for a setting or for the start of a name: `strdltn.editor` for all below it. */
	onChange: On<(touches: string) => boolean>;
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
