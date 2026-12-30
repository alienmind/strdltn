// The hot-swap made and wired: it steps through the Browser's items at the cursor of a song (src/extension/hotSwap.ts).
import { actions, type Disposable, notices } from '#host';
import * as vscode from 'vscode';
import { lf } from '../shared/sync';
import { HotSwap } from './hotSwap';
import type { Parts } from './parts';
import { isStrudel } from './songSessions';

export function setupHotSwap(p: Parts): Disposable[] {
	p.hotSwap = new HotSwap(p.output, {
		items: () => p.browser.all(),
		evaluate: (document) => p.sessions.evaluateIfPlaying(document),
		undoGroup: (document, on) => p.mixer.undoGroup(document, on),
		undoDepth: (document) => p.mixer.undoDepth(document),
		show: (view) => void p.browser.setHotSwap(view),
	});
	return [actions.register('strdltn.hotSwap', () => hotSwapAtCursor(p))];
}

/** Locks the hot-swap at the cursor of the song the user works in, picked as an insert picks it. */
export async function hotSwapAtCursor(p: Parts): Promise<boolean> {
	const native = vscode.window.activeTextEditor;
	const strudel = p.sessions.activeEditor() ?? (isStrudel(native) ? undefined : p.sessions.last('editor'));
	if (strudel) {
		const offset = await strudel.askCursor();
		if (offset !== undefined) return p.hotSwap.start(strudel.document, offset);
	}
	const editor = isStrudel(native) ? native : vscode.window.visibleTextEditors.find(isStrudel);
	if (editor) return p.hotSwap.start(editor.document, lf(editor.document.getText(new vscode.Range(new vscode.Position(0, 0), editor.selection.active))).length);
	void notices.tell('strdltn: open a .strudel song and put the cursor on a sound to hot-swap it.');
	return false;
}
