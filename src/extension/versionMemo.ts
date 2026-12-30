// A value read from a document's text once per version: for a reader called often (the clock comes every 400 ms while
// a song plays) whose text rarely changes.
import type { Song } from '#host';

export class VersionMemo<T> {
	private cached?: { uri: string; version: number; value: T };

	/** `read` gets the text with `\n` line endings. */
	constructor(private readonly read: (text: string) => T) {}

	of(document: Song): T {
		const uri = document.key;
		const cached = this.cached;
		if (cached && cached.uri === uri && cached.version === document.version) return cached.value;
		const value = this.read(document.text);
		this.cached = { uri, version: document.version, value };
		return value;
	}
}
