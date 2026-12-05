// A value read from a document's text once per version: for a reader called often (the clock comes every 400 ms while
// a song plays) whose text rarely changes.
import type * as vscode from 'vscode';
import { lf } from '../shared/sync';

export class VersionMemo<T> {
	private cached?: { uri: string; version: number; value: T };

	/** `read` gets the text with `\n` line endings. */
	constructor(private readonly read: (text: string) => T) {}

	of(document: vscode.TextDocument): T {
		const uri = document.uri.toString();
		const cached = this.cached;
		if (cached && cached.uri === uri && cached.version === document.version) return cached.value;
		const value = this.read(lf(document.getText()));
		this.cached = { uri, version: document.version, value };
		return value;
	}
}
