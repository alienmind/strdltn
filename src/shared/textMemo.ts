// A cache of the last few results of a pure function of a song's text. About ten readers on the host (Mixer, Rack,
// Arrangement, automation, clips...) and three on the engine page read the same text after one edit; each used to
// parse it again. The key is the text itself, so two documents with the same text share an entry and a stale entry
// can never answer for a new version. A thrown error is kept too and thrown again: half-typed code fails every reader
// the same way.

type Entry<T> = { value: T } | { error: unknown };

export interface TextMemo<T> {
	(text: string): T;
	/** How many calls ran the function (misses), and how many asked. */
	readonly stats: { calls: number; runs: number };
}

/** `fn` remembered for the last `size` texts, the most recently used kept longest. */
export function textMemo<T>(fn: (text: string) => T, size = 4): TextMemo<T> {
	const entries = new Map<string, Entry<T>>();
	const stats = { calls: 0, runs: 0 };
	const memo = (text: string): T => {
		stats.calls++;
		let entry = entries.get(text);
		if (entry) {
			// Move to the end: the Map's order is the eviction order.
			entries.delete(text);
		} else {
			stats.runs++;
			try {
				entry = { value: fn(text) };
			} catch (error) {
				entry = { error };
			}
			if (entries.size >= size) entries.delete(entries.keys().next().value as string);
		}
		entries.set(text, entry);
		if ('error' in entry) throw entry.error;
		return entry.value;
	};
	return Object.assign(memo, { stats });
}
