import { actions as commands, type Disposable, notices, Place, placeOf, uriOf } from '#host';
import * as vscode from 'vscode';
import type { ToArrangement } from '../shared/arrangement';
import { parseArrangement } from '../shared/controls';
import { lf, lineColumn } from '../shared/sync';
import { emptyHistory, type History, otherSongView, type PageMode, type Place as Visited, step, type ViewMode, visit } from '../shared/viewHistory';

/** What the modes need of the Strudel editor's session of a song. */
export interface ModePage {
	readonly document: vscode.TextDocument;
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

	constructor(private readonly actions: ViewModeActions) {
		this.disposables.push(
			vscode.window.tabGroups.onDidChangeTabs(() => this.follow()),
			vscode.window.onDidChangeActiveTextEditor(() => this.follow()),
			commands.register('strdltn.view.back', () => this.walk(-1)),
			commands.register('strdltn.view.forward', () => this.walk(1)),
			commands.register('strdltn.view.toggleArrangementSession', () => this.show(otherSongView(this.mode() ?? 'strudel'))),
			commands.register('strdltn.view.toggleDetail', () => this.actions.toggleDetail()),
			commands.register('strdltn.view.sections', () => this.pickSection()),
			// One button for the code: back to it from the Arrangement or the Session. Which code editor, the Strudel editor or
			// VS Code's, is VS Code's own editor picker; the button does not choose.
			commands.register('strdltn.view.code', () => this.show('strudel')),
			commands.register('strdltn.view.codeOn', () => undefined),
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

	/** The mode of the song in front, undefined when the front tab is not a song. */
	mode(): ViewMode | undefined {
		const page = this.actions.frontPage();
		if (page) return page.viewMode;
		return vscode.window.activeTextEditor?.document.languageId === 'strudel' ? 'text' : undefined;
	}

	private songUri(): Place | undefined {
		const page = this.actions.frontPage();
		if (page) return placeOf(page.document.uri);
		const editor = vscode.window.activeTextEditor;
		return editor?.document.languageId === 'strudel' ? placeOf(editor.document.uri) : undefined;
	}

	/** The front tab changed, or its mode: the lit button follows, and the place goes into the history. */
	follow(): void {
		const mode = this.mode();
		void commands.run('setContext', 'strdltn.viewMode', mode ?? '');
		const uri = this.songUri();
		if (mode && uri && !this.walking) this.history = visit(this.history, { uri: uri.key, mode, ...this.line(mode) });
	}

	private line(mode: ViewMode): { line?: number } {
		if (mode !== 'text') return {};
		const editor = vscode.window.activeTextEditor;
		return editor ? { line: editor.selection.active.line } : {};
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
		const native = vscode.window.activeTextEditor?.document;
		const document = this.actions.frontPage()?.document ?? (native?.languageId === 'strudel' ? native : undefined);
		if (!document) return;
		const { sections } = parseArrangement(lf(document.getText()));
		if (!sections.length) return void notices.tell('strdltn: this song has no sections: arrange(...), or clips with the section names in a comment.');
		const items = sections.map((s) => ({ label: s.label, description: `bars ${s.start + 1}-${s.start + s.cycles}`, bar: s.start }));
		const picked = await notices.pick(items, { hint: 'Show a section in the Arrangement' });
		if (!picked) return;
		await this.show('arrangement');
		this.actions.pageOf(placeOf(document.uri))?.arrangement({ type: 'showBar', bar: picked.bar });
	}

	/**
	 * A jump to an offset of the song's code (of the text with `\n` line ends, as the pages count, whatever the file has):
	 * a click on a clip's code. Shown in the Strudel editor, kept in the history.
	 */
	async jump(document: vscode.TextDocument, offset: number): Promise<void> {
		if (this.mode() !== 'strudel') await this.show('strudel');
		this.actions.pageOf(placeOf(document.uri))?.select(offset);
		this.jumped(document, offset);
	}

	/** The page went to the code at `offset` by itself (a click in a clip's popup): the place goes into the history. */
	jumped(document: vscode.TextDocument, offset: number): void {
		const line = lineColumn(lf(document.getText()), offset).line;
		this.history = visit(this.history, { uri: document.uri.toString(), mode: 'strudel', line });
		void commands.run('setContext', 'strdltn.viewMode', this.mode() ?? '');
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
			void commands.run('setContext', 'strdltn.viewMode', this.mode() ?? '');
		}
	}

	private async go(place: Visited): Promise<void> {
		const uri = Place.read(place.uri);
		if (this.songUri()?.toString() !== place.uri) {
			const open = this.actions.pageOf(uri) ? 'strdltn.editor' : 'default';
			await commands.run('vscode.openWith', uri, open);
		}
		await this.show(place.mode);
		if (place.line === undefined) return;
		const document = await vscode.workspace.openTextDocument(uriOf(uri));
		const lines = lf(document.getText()).split('\n');
		const offset = lines.slice(0, place.line).join('\n').length + (place.line > 0 ? 1 : 0);
		const editor = vscode.window.activeTextEditor;
		if (place.mode === 'text' && editor?.document === document) editor.selection = new vscode.Selection(place.line, 0, place.line, 0);
		else this.actions.pageOf(uri)?.select(offset);
	}

	/** For the integration test. */
	state(): { mode?: ViewMode; history: History } {
		return { mode: this.mode(), history: this.history };
	}
}
