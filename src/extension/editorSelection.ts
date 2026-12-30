// The cursors and selections of the native editor on a `.strudel` file, as ranges of offsets in its `\n` text, once
// they rest for a moment. The Rack and the Faders follow them; the Strudel editor's come from its page as `caret`.
import { disposable, type Disposable } from '#host';
import * as vscode from 'vscode';
import { lf } from '../shared/sync';

/** How long a cursor rests before it counts: not on every key, but soon enough to feel live. */
const REST_MS = 200;

export type SelectionRanges = { from: number; to: number }[];

export function onStrudelSelection(listener: (document: vscode.TextDocument, ranges: SelectionRanges) => void): Disposable {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const subscription = vscode.window.onDidChangeTextEditorSelection((event) => {
		const document = event.textEditor.document;
		if (document.languageId !== 'strudel') return;
		const selections = event.selections;
		clearTimeout(timer);
		timer = setTimeout(() => {
			const offset = (position: vscode.Position) => lf(document.getText(new vscode.Range(new vscode.Position(0, 0), position))).length;
			listener(document, selections.map((s) => ({ from: offset(s.anchor), to: offset(s.active) })));
		}, REST_MS);
	});
	return disposable(() => {
		clearTimeout(timer);
		subscription.dispose();
	});
}
