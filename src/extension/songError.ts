// The error of a song's evaluation as a problem of its document, in the Problems view and as a squiggle.
import * as vscode from 'vscode';
import { lf, lineColumn } from '../shared/sync';

/**
 * An error the webview could place goes where it is; one it could not goes on the first line: the Problems view needs a
 * line, and the message is what matters. The offsets are in the webview's text with `\n` line endings; line and column
 * fit the document whatever its line endings.
 */
export function songErrorDiagnostic(document: vscode.TextDocument, error: { message: string; from?: number; to?: number }): vscode.Diagnostic {
	let range = document.lineAt(0).range;
	if (error.from !== undefined && error.to !== undefined && error.to <= document.getText().length) {
		const text = lf(document.getText());
		const from = lineColumn(text, error.from);
		const to = lineColumn(text, error.to);
		range = new vscode.Range(from.line, from.character, to.line, to.character);
	}
	const diagnostic = new vscode.Diagnostic(range, error.message, vscode.DiagnosticSeverity.Error);
	diagnostic.source = 'strdltn';
	return diagnostic;
}
