// The pages of the tool. In the web editor a page is an element of the one document, not a frame: the document mounts it
// by its name, and the messages go over the worker's line.
import type { Place } from '../model/place';
import type { Page, PageContent } from '../model/views';
import { type Disposable, Signal } from '../model/signal';
import { files } from './files';
import { post } from './shell';

let made = 0;

export class MountedPage implements Page {
	readonly id = ++made;
	readonly gone = false;
	private readonly received = new Signal<unknown>();

	constructor(
		private readonly place: 'view' | 'panel' | 'song',
		private readonly view: string,
	) {}

	load({ name, body = '<div id="app"></div>' }: PageContent): void {
		post({ type: 'mount', webview: this.id, place: this.place, view: this.view, script: name, body });
	}

	empty(_note: string): void {
		post({ type: 'dispose', webview: this.id });
	}

	address(file: Place): string {
		return file.onThisDisk ? files.address(file.path) : file.key;
	}

	async post(message: unknown): Promise<void> {
		post({ type: 'post', webview: this.id, message });
	}

	hear<T>(listener: (message: T) => void): Disposable {
		return this.received.on((message) => listener(message as T));
	}

	receive(message: unknown): void {
		this.received.fire(message);
	}

	close(): void {
		post({ type: 'dispose', webview: this.id });
		this.received.dispose();
	}
}

const typeOf = (message: unknown): string => (typeof message === 'object' && message !== null && 'type' in message ? String(message.type) : '');

/** The id of the question that marks the end of the song before. The host's own ids are positive. */
const OPENED = -1;
const OF_A_SONG = new Set(['push', 'caret', 'cursor', 'state', 'evaluated', 'devices', 'clock', 'sliders', 'clipEditor', 'clipEditorClosed']);

/**
 * The page of the songs. There is one, whatever number of songs is open: Strudel writes its scope into the page's
 * globals and has one audio context. The song in front owns it. A song that gets it is told that its page is `ready`, as
 * after a reload, and answers with a new `init`.
 */
export class SongPage {
	private owner: PageShare | undefined;
	private loaded = false;
	private late = false;
	private mounted = false;
	/** The page itself: every song posts to it. */
	private readonly page = new MountedPage('song', 'strdltn.editor');

	constructor() {
		this.page.hear((message) => this.heard(message));
	}

	/**
	 * What the page posted before it opened the new song belongs to the song before: a late push would be written into
	 * the wrong file. The page answers in order, so its answer to a question asked after `init` ends that.
	 */
	private heard(message: unknown): void {
		const type = typeOf(message);
		if (type === 'cursor' && (message as { id?: unknown }).id === OPENED) {
			this.late = false;
			return;
		}
		if (type === 'ready') this.loaded = true;
		if (!this.late || !OF_A_SONG.has(type)) this.owner?.receive(message);
	}

	/** The owner's `init` went to the page. */
	opening(): void {
		this.post({ type: 'askCursor', id: OPENED });
	}

	get id(): number {
		return this.page.id;
	}

	/** Every song brings the same content: the first one mounts it. */
	load(content: PageContent): void {
		if (this.mounted) return;
		this.mounted = true;
		this.page.load(content);
	}

	owns(song: PageShare): boolean {
		return this.owner === song;
	}

	give(song: PageShare): void {
		if (this.owner === song) return;
		this.owner?.lost();
		this.owner = song;
		this.late = this.loaded;
		if (this.loaded) song.receive({ type: 'ready' });
	}

	/** The tab of the song closed. */
	drop(song: PageShare): void {
		if (this.owner !== song) return;
		this.owner = undefined;
		this.post({ type: 'stop' });
	}

	post(message: unknown): void {
		void this.page.post(message);
	}

	receive(message: unknown): void {
		this.page.receive(message);
	}
}

/** What a song may be asked while another one has the page, that must still happen: its tab comes to the front for it. */
const WAKES = new Set(['play', 'render', 'record']);

/** A song's share of the page. */
export class PageShare extends MountedPage {
	private waiting: unknown[] = [];
	/** The view of the song (code, Arrangement, Session), shown again when it gets the page back. */
	private viewMode: unknown;

	constructor(
		private readonly shared: SongPage,
		private readonly wake: () => void,
	) {
		super('song', 'strdltn.editor');
	}

	override load(content: PageContent): void {
		this.shared.load(content);
	}

	override async post(message: unknown): Promise<void> {
		const type = typeOf(message);
		if (type === 'viewMode') this.viewMode = message;
		if (this.shared.owns(this)) {
			this.shared.post(message);
			if (type === 'init') {
				this.shared.opening();
				this.replay();
			}
		} else if (WAKES.has(type)) {
			this.waiting.push(message);
			this.wake();
		}
	}

	/** Another song has the page: this one does not sound any more, and the window of its clip is gone. */
	lost(): void {
		this.receive({ type: 'clipEditorClosed' });
		this.receive({ type: 'state', state: { started: false, audio: 'suspended', needsClick: false } });
	}

	override close(): void {
		this.shared.drop(this);
	}

	private replay(): void {
		if (this.viewMode) this.shared.post(this.viewMode);
		for (const message of this.waiting.splice(0)) this.shared.post(message);
	}
}
