// The pages of the tool and where they are shown: a view at the side or below, or a tab. A page is one of ours from
// `dist/`; it talks with its host in messages and never knows which of the two it is in.
import type { Place } from './place';
import type { Disposable, On } from './signal';
import type { Song } from './song';

export interface PageContent {
	/** The page's script and style: `<name>.js` and `<name>.css` of the build. */
	name: string;
	/** The elements the script looks for. Default: one empty `#app`. */
	body?: string;
	/** The script is a module. */
	module?: boolean;
	/** The folders it may load files from, beside the tool's own. */
	reads?: readonly Place[];
	/**
	 * Rules of a Content Security Policy, by directive, each in place of the strict one a page gets by default. `'self'`
	 * stands for the tool's own files and `reads`. A host whose page is its own document has one policy for all of it.
	 */
	policy?: Readonly<Record<string, string>>;
}

export interface Page {
	load(content: PageContent): void;
	/** Takes the page away, with all that runs in it, and leaves a line of text. */
	empty(note: string): void;
	/** The address a loaded page finds a file at. */
	address(file: Place): string;
	post(message: unknown): Promise<void>;
	/** The type is what the page is known to send: nothing checks it here. */
	hear<T>(listener: (message: T) => void): Disposable;
	/** A message found nobody any more. */
	readonly gone: boolean;
}

/** A page in its place. */
export interface Shown {
	readonly page: Page;
	readonly visible: boolean;
	/** It came into sight or went out of it, or it got to the front or left it. */
	onSight: On<void>;
	onClose: On<void>;
}

export interface View extends Shown {
	/** Brings it into sight. The focus stays where it is. */
	reveal(): void;
}

export interface PageTab extends Shown {
	title: string;
	/** The user works in it. */
	readonly active: boolean;
	/** `quietly` leaves the focus where it is. `here` moves the tab to where the user works. */
	reveal(options?: { quietly?: boolean; here?: boolean }): void;
	close(): void;
}

export interface TabOptions {
	/** One name for all tabs of this sort. */
	kind: string;
	title: string;
	/** Next to what the user works in, not over it. */
	beside?: boolean;
	quietly?: boolean;
	/** The page lives on while another tab is in front. */
	keep?: boolean;
}

/** A browser inside the window, for a page that must be a document of its own. */
export interface InsideBrowser {
	there(): Promise<boolean>;
	/** In a tab that stays. It takes the focus. */
	open(address: string): Promise<void>;
}

/** The views are declared in package.json and named by their id there. */
export interface Views {
	/** Opens a view and gives it the focus. `quietly` leaves the focus in the editor, and a small screen as it is. */
	reveal(view: string, options?: { quietly?: boolean }): Promise<void>;
	/** `made` gets the view when it is first seen. `keep`: its page lives on while it is hidden. */
	fill(view: string, made: (view: View) => void, options?: { keep?: boolean }): Disposable;
	tab(options: TabOptions): PageTab;
	/** `open` gets each song that is opened in the Strudel editor, with the tab it is in. The page of a hidden tab lives on. */
	editor(open: (song: Song, tab: PageTab) => void): Disposable;
	/** Takes the tab in front into a window of its own, where a host has such windows. */
	popOut(): Promise<void>;
	/** A name the `when` rules of package.json read. */
	flag(name: string, value: unknown): void;
	/** What a view shows now, in a few words beside its name. */
	describe(view: string, text: string): void;
	readonly inside: InsideBrowser;
}
