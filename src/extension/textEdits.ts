import { notices } from '#host';
import * as vscode from 'vscode';
import type { Edits } from '../shared/chains';
import { lineColumn } from '../shared/sync';

/**
 * Applies edits made on `text` (the document read with `\n` line endings, as `lf()` gives it) as one undo step. A
 * refusal shows in the status bar. True when the document changed.
 */
export async function applyEdits(document: vscode.TextDocument, text: string, result: Edits): Promise<boolean> {
	if ('refused' in result) {
		notices.hint(`strdltn: ${result.refused}`, 5000);
		return false;
	}
	if (!result.edits.length) return false;
	const edit = new vscode.WorkspaceEdit();
	for (const change of result.edits) edit.replace(document.uri, rangeIn(text, change.from, change.to), change.insert);
	return vscode.workspace.applyEdit(edit);
}

/** The position of an offset of `text` (the document read with `\n` line endings, as `lf()` gives it) in its document. */
export function positionIn(text: string, offset: number): vscode.Position {
	const at = lineColumn(text, offset);
	return new vscode.Position(at.line, at.character);
}

/** The range from `from` to `to` of `text` (read with `\n` line endings) in its document. */
export function rangeIn(text: string, from: number, to: number): vscode.Range {
	return new vscode.Range(positionIn(text, from), positionIn(text, to));
}
