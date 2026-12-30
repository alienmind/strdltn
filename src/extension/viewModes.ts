import { actions as commands, disk, type Disposable, notices, Place, type Song, songs, tabs, texts, views } from '#host';
import type { ToArrangement } from '../shared/arrangement';
import { parseArrangement } from '../shared/controls';
import { lineColumn, offsetAt } from '../shared/sync';
import { emptyHistory, type History, otherSongView, type PageMode, type Place as Visited, step, type ViewMode, visit } from '../shared/viewHistory';

/** What the modes need of the Strudel editor's session of a song. */
export interface ModePage {
	readonly document: Song;
	viewMode: PageMode;
	showMode(mode: PageMode): void;
	select(offset: number): void;
	arrangement(message: ToArrangement): void;
}

export interface ViewModeActions {
	/** The Strudel editor's session in front, if the front tab is one. */
	frontPage(): ModePage | undefined;
	/** The session of a song's Strudel editor, once it is open. */
	pageOf(uri: Place): ModePage | undefined;
	/** Reopens the front song's tab in the other editor (`strdltn.toggleMode`). */
	toggleEditor(): Promise<void>;
	/** The Devices panel between the Rack and the clip editor of the part at the cursor. */
	toggleDetail(): void;
}

/**
 * The song's central viewport: its tab shows the Strudel editor, VS Code's text editor, the
 * Arrangement or the Session, switched by the buttons of its title bar, Live's keys, and Back and Forward. The context
 * key `strdltn.viewMode` picks the lit button. See "Central viewport" in doc/ARCHITECTURE.md.
 */
export class ViewModes implements Disposable {
	private history: History = emptyHistory();
	private readonly disposables: Disposable[] = [];
	/** While Back or Forward shows a place, the place is not visited again. */
	private walking = false;
	/** The view a song opens in. The web editor on a phone asks for the Session (`strdltn.view.opensIn`). */
	private first: PageMode = 'strudel';
	private readonly opened = new WeakSet<ModePage>();

	constructor(private readonly actions: ViewModeActions) {
		this.disposables.push(
			tabs.onChange(() => this.follow()),
			texts.onFront(() => this.follow()),
			commands.register('strdltn.view.back', () => this.walk(-1)),
			commands.register('strdltn.view.forward', () => this.walk(1)),
			commands.register('strdltn.view.toggleArrangementSession', () => this.show(otherSongView(this.mode() ?? 'strudel'))),
			commands.register('strdltn.view.toggleDetail', () => this.actions.toggleDetail()),
			commands.register('strdltn.view.sections', () => this.pickSection()),
			// One button for the code: back to it from the Arrangement or the Session. Which code editor, the Strudel editor or
			// VS Code's, is VS Code's own editor picker; the button does not choose.
			commands.register('strdltn.view.code', () => this.show('strudel')),
			commands.register('strdltn.view.codeOn', () => undefined),
			commands.register('strdltn.view.opensIn', (mode: PageMode) => void (this.first = mode)),
		);
		for (const mode of ['strudel', 'text', 'arrangement', 'session'] as const) {
			this.disposables.push(
				commands.register(`strdltn.view.${mode}`, () => this.show(mode)),
				// The lit button of the mode in front: a click on it does nothing but say where you are.
				commands.register(`strdltn.view.${mode}On`, () => this.show(mode)),
			);
		}
		this.follow();
	}

	dispose(): void {
		for (const d of this.disposables) d.dispose();
	}

	/** A song's page is there for the first time. A song without sections has nothing to launch: it opens as code. */
	pageReady(page: ModePage): void {
		if (this.opened.has(page)) return;
		this.opened.add(page);
		if (this.first !== page.viewMode && parseArrangement(page.document.text).sections.length) page.showMode(this.first);
	}

	/** The mode of the song in front, undefined when the front tab is not a song. */
	mode(): ViewMode | undefined {
		const page = this.actions.frontPage();
		if (page) return page.viewMode;
		return texts.front ? 'text' : undefined;
	}

	private songUri(): Place | undefined {
		const page = this.actions.frontPage();
		if (page) return page.document.place;
		return texts.front?.song.place;
	}

	/** The front tab changed, or its mode: the lit button follows, and the place goes into the history. */
	follow(): void {
		const mode = this.mode();
		views.flag('strdltn.viewMode', mode ?? '');
		const uri = this.songUri();
		if (mode && uri && !this.walking) this.history = visit(this.history, { uri: uri.key, mode, ...this.line(mode) });
	}

	private line(mode: ViewMode): { line?: number } {
		if (mode !== 'text') return {};
		const view = texts.front;
		return view ? { line: lineColumn(view.song.text, view.selections[0]?.head ?? 0).line } : {};
	}

	/** Shows the song in front in `mode`, reopening its tab in the other editor when the code mode changes sides. */
	async show(mode: ViewMode): Promise<void> {
		const current = this.mode();
		if (!current) return;
		if ((current === 'text') !== (mode === 'text')) await this.actions.toggleEditor();
		if (mode !== 'text') {
			const uri = this.songUri();
			const page = uri && this.actions.pageOf(uri);
			if (page && page.viewMode !== mode) page.showMode(mode);
		}
		this.follow();
	}

	/**
	 * The title bar's list of the song's sections, in either editor: the one picked shows in the Arrangement with its
	 * first bar at the left (a song in VS Code's text editor goes over to the Strudel editor for it).
	 */
	private async pickSection(): Promise<void> {
		const document = this.actions.frontPage()?.document ?? texts.front?.song;
		if (!document) return;
		const { sections } = parseArrangement(document.text);
		if (!sections.length) return void notices.tell('strdltn: this song has no sections: arrange(...), or clips with the section names in a comment.');
		const items = sections.map((s) => ({ label: s.label, description: `bars ${s.start + 1}-${s.start + s.cycles}`, bar: s.start }));
		const picked = await notices.pick(items, { hint: 'Show a section in the Arrangement' });
		if (!picked) return;
		await this.show('arrangement');
		this.actions.pageOf(document.place)?.arrangement({ type: 'showBar', bar: picked.bar });
	}

	/**
	 * A jump to an offset of the song's code (of the text with `\n` line ends, as the pages count, whatever the file has):
	 * a click on a clip's code. Shown in the Strudel editor, kept in the history.
	 */
	async jump(document: Song, offset: number): Promise<void> {
		if (this.mode() !== 'strudel') await this.show('strudel');
		this.actions.pageOf(document.place)?.select(offset);
		this.jumped(document, offset);
	}

	/** The page went to the code at `offset` by itself (a click in a clip's popup): the place goes into the history. */
	jumped(document: Song, offset: number): void {
		const line = lineColumn(document.text, offset).line;
		this.history = visit(this.history, { uri: document.key, mode: 'strudel', line });
		views.flag('strdltn.viewMode', this.mode() ?? '');
	}

	private async walk(by: -1 | 1): Promise<void> {
		const { history, place } = step(this.history, by);
		if (!place) return;
		this.history = history;
		this.walking = true;
		try {
			await this.go(place);
		} finally {
			this.walking = false;
			views.flag('strdltn.viewMode', this.mode() ?? '');
		}
	}

	private async go(place: Visited): Promise<void> {
		const uri = Place.read(place.uri);
		// A song without a file that was closed since: showing it would open an empty one with its name.
		if (!songs.find(uri) && !(await disk.facts(uri).catch(() => undefined))) return;
		if (this.songUri()?.key !== place.uri) {
			await tabs.show(uri, this.actions.pageOf(uri) ? 'song' : 'text');
		}
		await this.show(place.mode);
		if (place.line === undefined) return;
		const document = await songs.read(uri);
		const offset = offsetAt(document.text, place.line, 0);
		if (place.mode === 'text' && texts.front?.song === document) await texts.open(document, offset);
		else this.actions.pageOf(uri)?.select(offset);
	}

	/** For the integration test. */
	state(): { mode?: ViewMode; history: History } {
		return { mode: this.mode(), history: this.history };
	}
}
