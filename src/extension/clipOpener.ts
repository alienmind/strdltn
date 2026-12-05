// The ways into the clip editor popup: the Rack's Expand, Edit notes and a double click in the Arrangement or the
// Session, the clip button of the Strudel editor's gutter, `strdltn.clip.open` and `strdltn.clip.openLine`. Each one
// shows the song in its Strudel editor first (the popup lives in that page), selects the part's Rack in the Devices
// view, and opens the clip that the cursor of either editor points at. See "Clip editors" in doc/ARCHITECTURE.md.
import * as vscode from 'vscode';
import { lf } from '../shared/sync';
import type { ClipEditors } from './clips';

/** The Strudel editor's page of a song, as the opener needs it. */
export interface OpenerPage {
	readonly document: vscode.TextDocument;
	readonly ready: boolean;
	askCursor(): Promise<number | undefined>;
}

export interface ClipOpenerActions {
	/** The Strudel editor's page of a song, if it is open. */
	pageOf(document: vscode.TextDocument): OpenerPage | undefined;
	/** The Strudel editor's page in front, if the front tab is one. */
	frontPage(): OpenerPage | undefined;
	/** Shows the song in its Strudel editor: the tab of VS Code's text editor in front is switched, else the song opens. */
	showStrudel(document: vscode.TextDocument): Promise<void>;
	/** Part `chain` becomes the part of the Devices view's Rack. */
	selectRack(document: vscode.TextDocument, chain: number): void;
}

export interface ClipOpenOptions {
	/** The first cycle shown (a bar of the Arrangement). */
	from?: number;
	/** The clip of a part in clip form, else the one the cursor points at, else the one playing, else the first. */
	clip?: string;
	/** An offset of the song's text (`\n` line ends) where a cursor is, when the caller knows it. */
	cursor?: number;
}

export class ClipOpener {
	constructor(
		private readonly clips: ClipEditors,
		private readonly actions: ClipOpenerActions,
	) {}

	/** Opens the clip editor of part `chain` (an index of `readChains`) in the popup over the song's viewport. */
	async open(document: vscode.TextDocument, chain: number, options: ClipOpenOptions = {}): Promise<boolean> {
		const cursor = options.cursor ?? (await this.cursorOf(document));
		const page = await this.strudelPage(document);
		if (!page) {
			void vscode.window.showInformationMessage('strdltn: the song did not open in the Strudel editor, so its clip editor cannot show.');
			return false;
		}
		this.actions.selectRack(document, chain);
		return this.clips.open(document, chain, { from: options.from, clip: options.clip, cursor });
	}

	/** `strdltn.clip.open`: the part under the cursor of the song in front, in either editor. */
	async atCursor(): Promise<void> {
		const native = vscode.window.activeTextEditor;
		const page = this.actions.frontPage();
		const document = page?.document ?? (native?.document.languageId === 'strudel' ? native.document : undefined);
		const cursor = document && (await this.cursorOf(document));
		const chain = document && cursor !== undefined ? this.clips.chainAt(document, cursor) : undefined;
		if (document && chain !== undefined) return void (await this.open(document, chain, { cursor }));
		void vscode.window.showInformationMessage('strdltn: put the cursor on a part of a song to open its clip.');
	}

	/** `strdltn.clip.openLine`: "Open Clip Editor of this part" in the line-number menu of VS Code's text editor. */
	async atLine(arg?: { lineNumber: number; uri: vscode.Uri }): Promise<void> {
		if (!arg?.uri) return this.atCursor();
		const document = await vscode.workspace.openTextDocument(arg.uri);
		const line = document.lineAt(arg.lineNumber - 1);
		const offset = lf(document.getText(new vscode.Range(new vscode.Position(0, 0), new vscode.Position(line.lineNumber, line.firstNonWhitespaceCharacterIndex)))).length;
		const chain = this.clips.chainAt(document, offset);
		if (chain === undefined) return void vscode.window.showInformationMessage('strdltn: this line is not part of a melody or drum part.');
		await this.open(document, chain, { cursor: offset });
	}

	commands(): vscode.Disposable[] {
		return [
			vscode.commands.registerCommand('strdltn.clip.open', () => this.atCursor()),
			vscode.commands.registerCommand('strdltn.clip.openLine', (arg?: { lineNumber: number; uri: vscode.Uri }) => this.atLine(arg)),
		];
	}

	/** The cursor in the song: of VS Code's text editor when it shows the song, else of the Strudel editor's page. */
	private async cursorOf(document: vscode.TextDocument): Promise<number | undefined> {
		const native = vscode.window.activeTextEditor;
		if (native?.document === document) return lf(document.getText(new vscode.Range(new vscode.Position(0, 0), native.selection.active))).length;
		return this.actions.pageOf(document)?.askCursor();
	}

	/** The song's Strudel editor page, ready for messages; opened first when the song shows in VS Code's text editor or not at all. */
	private async strudelPage(document: vscode.TextDocument): Promise<OpenerPage | undefined> {
		if (!this.actions.pageOf(document)) await this.actions.showStrudel(document);
		// A new page loads the engine before it says it is ready: up to 30 s on a slow machine.
		for (let i = 0; i < 300; i++) {
			const page = this.actions.pageOf(document);
			if (page?.ready) return page;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		return undefined;
	}
}
