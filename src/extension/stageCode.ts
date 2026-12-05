// "Code on stage" (`strdltn.stage.showCode`), the host's side: what the engine page's copy of the code shows (src/engine/
// stageCode.ts). The active song's text, its cursor and selection (from the Strudel editor's `caret`, or the native
// editor's selection), the editor's look, whether the page plays that song, and its error. Sent whole, at most every
// 50 ms: a song is a few KB, and the page diffs it against what it shows so that the marks of its notes move with the text.
import * as vscode from 'vscode';
import { SHOW_CODE_SETTING, type StageCodeView } from '../shared/stageCode';
import { lf, offsetAt } from '../shared/sync';
import { editorSettings } from './editorSettings';

const SEND_MS = 50;

export interface StageCodeDeps {
	/** The song in front: the one the Faders and the Rack follow. */
	front(): vscode.TextDocument | undefined;
	/** The song the engine page plays. */
	playing(): vscode.TextDocument | undefined;
	/** The error of the song's last evaluation. */
	error(document: vscode.TextDocument): string | undefined;
	/** True while the songs sound in the engine page and a page is connected. */
	connected(): boolean;
	send(view: StageCodeView): void;
}

export class StageCodeHost implements vscode.Disposable {
	private readonly disposables: vscode.Disposable[] = [];
	/** The last selection of each song, as offsets of its `\n` text. */
	private readonly selections = new WeakMap<vscode.TextDocument, { anchor: number; head: number }>();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private shownOff = false;

	constructor(private readonly deps: StageCodeDeps) {
		this.disposables.push(
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (event.affectsConfiguration(`strdltn.${SHOW_CODE_SETTING}`) || event.affectsConfiguration('strdltn.editor') || event.affectsConfiguration('editor.fontSize') || event.affectsConfiguration('editor.fontFamily')) this.follow();
			}),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.document === this.document()) this.follow();
			}),
			vscode.window.onDidChangeTextEditorSelection((event) => {
				const document = event.textEditor.document;
				const main = event.selections[0];
				if (!main || document.languageId !== 'strudel') return;
				const text = lf(document.getText());
				this.caret(document, offsetAt(text, main.active.line, main.active.character), offsetAt(text, main.anchor.line, main.anchor.character));
			}),
		);
	}

	/** The cursor of the Strudel editor of `document` moved (its `caret`, offsets of the `\n` text). */
	caret(document: vscode.TextDocument, head: number, anchor: number): void {
		this.selections.set(document, { anchor, head });
		if (document === this.document()) this.follow();
	}

	/** Something the copy shows changed: the song in front, what plays, an error, the page. */
	follow(): void {
		this.timer ??= setTimeout(() => {
			this.timer = undefined;
			this.send();
		}, SEND_MS);
	}

	/** The page (re)connected: it shows nothing until it is told. */
	resend(): void {
		this.shownOff = false;
		this.follow();
	}

	dispose(): void {
		clearTimeout(this.timer);
		this.disposables.forEach((d) => d.dispose());
	}

	private document(): vscode.TextDocument | undefined {
		return this.deps.front() ?? this.deps.playing();
	}

	private send(): void {
		if (!this.deps.connected()) return;
		const show = vscode.workspace.getConfiguration('strdltn').get<boolean>(SHOW_CODE_SETTING, false);
		const document = this.document();
		const { theme, fontFamily, fontSize } = editorSettings();
		const look = { theme, fontFamily, fontSize };
		if (!show || !document) {
			// Once is enough: the page keeps nothing of the code while it is off.
			if (!this.shownOff) this.deps.send({ show: false, text: '', anchor: 0, head: 0, playing: false, ...look });
			this.shownOff = true;
			return;
		}
		this.shownOff = false;
		const selection = this.selections.get(document) ?? { anchor: 0, head: 0 };
		const error = this.deps.error(document);
		this.deps.send({ show, text: lf(document.getText()), ...selection, playing: document === this.deps.playing(), ...look, ...(error ? { error } : {}) });
	}
}
