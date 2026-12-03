import * as vscode from 'vscode';
import { lf, lineColumn } from '../shared/sync';

/**
 * The error of an evaluation as a problem of the document. An error we could not place goes on the first line: the
 * Problems view needs a line, and the message is what matters.
 */
export function evalProblem(document: vscode.TextDocument, error: { message: string; from?: number; to?: number }): vscode.Diagnostic {
	const placed = error.from !== undefined && error.to !== undefined && error.to <= document.getText().length;
	let range = document.lineAt(0).range;
	if (placed) {
		// The offsets are in the webview's text with `\n` line endings. Line and column fit the document whatever its line endings.
		const text = lf(document.getText());
		const from = lineColumn(text, error.from!);
		const to = lineColumn(text, error.to!);
		range = new vscode.Range(from.line, from.character, to.line, to.character);
	}
	const diagnostic = new vscode.Diagnostic(range, error.message, vscode.DiagnosticSeverity.Error);
	diagnostic.source = 'strdltn';
	return diagnostic;
}
