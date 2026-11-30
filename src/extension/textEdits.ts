import * as vscode from 'vscode';
import type { Edits } from '../shared/chains';
import { lineColumn } from '../shared/sync';

/**
 * Applies edits made on `text` (the document read with `\n` line endings, as `lf()` gives it) as one undo step. A
 * refusal shows in the status bar. True when the document changed.
 */
export async function applyEdits(document: vscode.TextDocument, text: string, result: Edits): Promise<boolean> {
	if ('refused' in result) {
		vscode.window.setStatusBarMessage(`strdltn: ${result.refused}`, 5000);
		return false;
	}
	if (!result.edits.length) return false;
	const edit = new vscode.WorkspaceEdit();
	for (const change of result.edits) {
		const from = lineColumn(text, change.from);
		const to = lineColumn(text, change.to);
		edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
	}
	return vscode.workspace.applyEdit(edit);
}
