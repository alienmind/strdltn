// The webviews of the extension. In the web editor a webview is an element of the page, not a frame: the page mounts the
// view the HTML names (its script and the elements around it), and the messages go over the worker's line.
import { EventEmitter } from './basics';
import { files } from './files';
import { post } from './shell';
import type { Uri } from './uri';

export type Place = 'view' | 'panel' | 'song';

/** The script of a page's HTML, and the elements before it that the script looks for. */
export function readPage(html: string): { script: string; body: string } | undefined {
	const script = /<script[^>]*\ssrc="[^"]*?([\w-]+)\.js[^"]*"/.exec(html)?.[1];
	const body = /<body[^>]*>([\s\S]*?)<script/.exec(html)?.[1];
	return script && body !== undefined ? { script, body } : undefined;
}

let made = 0;

export class Webview {
	readonly id = ++made;
	options: unknown = {};
	readonly cspSource = "'self'";
	private page = '';
	private readonly received = new EventEmitter<unknown>();
	readonly onDidReceiveMessage = this.received.event;

	constructor(
		private readonly place: Place,
		private readonly view: string,
	) {}

	get html(): string {
		return this.page;
	}

	set html(html: string) {
		this.page = html;
		const page = readPage(html);
		if (page) post({ type: 'mount', webview: this.id, place: this.place, view: this.view, ...page });
		else post({ type: 'dispose', webview: this.id });
	}

	asWebviewUri(uri: Uri): Uri {
		return files.webUri(uri);
	}

	postMessage(message: unknown): Promise<boolean> {
		post({ type: 'post', webview: this.id, message });
		return Promise.resolve(true);
	}

	receive(message: unknown): void {
		this.received.fire(message);
	}

	dispose(): void {
		post({ type: 'dispose', webview: this.id });
		this.received.dispose();
	}
}

const typeOf = (message: unknown): string => (typeof message === 'object' && message !== null && 'type' in message ? String(message.type) : '');

/** The id of the question that marks the end of the song before. The host's own ids are positive. */
const OPENED = -1;
const OF_A_SONG = new Set(['push', 'caret', 'cursor', 'state', 'evaluated', 'devices', 'clock', 'sliders']);

/**
 * The page of the songs. There is one, whatever number of songs is open: Strudel writes its scope into the page's
 * globals and has one audio context. The song in front owns it. A song that gets it is told that its page is `ready`, as
 * after a reload, and answers with a new `init`.
 */
export class SongPage {
	private owner: SongWebview | undefined;
	private loaded = false;
	private late = false;
	/** The page itself: every song posts to this webview. */
	private readonly page = new Webview('song', 'strdltn.editor');

	constructor() {
		this.page.onDidReceiveMessage((message) => this.heard(message));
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
		this.postMessage({ type: 'askCursor', id: OPENED });
	}

	get webview(): number {
		return this.page.id;
	}

	mount(html: string): void {
		if (!this.page.html) this.page.html = html;
	}

	owns(song: SongWebview): boolean {
		return this.owner === song;
	}

	give(song: SongWebview): void {
		if (this.owner === song) return;
		this.owner?.lost();
		this.owner = song;
		this.late = this.loaded;
		if (this.loaded) song.receive({ type: 'ready' });
	}

	/** The tab of the song closed. */
	drop(song: SongWebview): void {
		if (this.owner !== song) return;
		this.owner = undefined;
		this.page.postMessage({ type: 'stop' });
	}

	postMessage(message: unknown): void {
		void this.page.postMessage(message);
	}

	receive(message: unknown): void {
		this.page.receive(message);
	}
}

/** What a song may be asked while another one has the page, that must still happen: its tab comes to the front for it. */
const WAKES = new Set(['play', 'render', 'record']);

/** A song's share of the page. */
export class SongWebview extends Webview {
	private waiting: unknown[] = [];
	/** The view of the song (code, Arrangement, Session), shown again when it gets the page back. */
	private viewMode: unknown;

	constructor(
		private readonly shared: SongPage,
		private readonly wake: () => void,
	) {
		super('song', 'strdltn.editor');
	}

	override get html(): string {
		return super.html;
	}

	override set html(html: string) {
		this.shared.mount(html);
	}

	override postMessage(message: unknown): Promise<boolean> {
		const type = typeOf(message);
		if (type === 'viewMode') this.viewMode = message;
		if (this.shared.owns(this)) {
			this.shared.postMessage(message);
			if (type === 'init') {
				this.shared.opening();
				this.replay();
			}
		} else if (WAKES.has(type)) {
			this.waiting.push(message);
			this.wake();
		}
		return Promise.resolve(true);
	}

	/** Another song has the page: this one does not sound any more. */
	lost(): void {
		this.receive({ type: 'state', state: { started: false, audio: 'suspended', needsClick: false } });
	}

	override dispose(): void {
		this.shared.drop(this);
	}

	private replay(): void {
		if (this.viewMode) this.shared.postMessage(this.viewMode);
		for (const message of this.waiting.splice(0)) this.shared.postMessage(message);
	}
}
