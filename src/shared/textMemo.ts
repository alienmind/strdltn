// A cache of the last few results of a pure function of a song's text. After one edit about ten readers on the host
// (Faders, Rack, Arrangement, automation, clips...) and three on the engine page read the same text; with this they
// share one parse. The key is the text itself, so two documents with the same text share an entry and an old entry
// can never answer for a new version. A thrown error is kept and thrown again: half-typed code fails every reader the
// same way, for the cost of one parse.

type Entry<T> = { value: T } | { error: unknown };

export interface TextMemo<T> {
	(text: string): T;
	/** How many calls asked, and how many ran the function (misses). */
	readonly stats: { calls: number; runs: number };
}

export interface TextMemoOptions {
	/** How many texts are kept, the most recently used longest. */
	size?: number;
	/**
	 * Every caller gets the same object, so none may write into it. Under `node --test` the result is frozen, deeply, so
	 * a reader that writes into it fails in its unit test rather than corrupting what the other readers see.
	 */
	shared?: boolean;
}

/** Set by `node --test` in the process that runs a test file. Not set in the extension host or in a page. */
const UNDER_TEST = !!(globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.NODE_TEST_CONTEXT;

/** `fn` remembered for the last `size` texts. */
export function textMemo<T>(fn: (text: string) => T, options: TextMemoOptions = {}): TextMemo<T> {
	const size = options.size ?? 4;
	const freeze = !!options.shared && UNDER_TEST;
	const entries = new Map<string, Entry<T>>();
	const stats = { calls: 0, runs: 0 };
	const run = (text: string): Entry<T> => {
		stats.runs++;
		try {
			const value = fn(text);
			return { value: freeze ? deepFreeze(value) : value };
		} catch (error) {
			// Kept, and thrown again below to this caller and every later one.
			return { error };
		}
	};
	const memo = (text: string): T => {
		stats.calls++;
		let entry = entries.get(text);
		if (entry) {
			// Taken out and put back at the end: the Map's order is the order of eviction.
			entries.delete(text);
		} else {
			entry = run(text);
			if (entries.size >= size) entries.delete(entries.keys().next().value as string);
		}
		entries.set(text, entry);
		if ('error' in entry) throw entry.error;
		return entry.value;
	};
	return Object.assign(memo, { stats });
}

function deepFreeze<T>(value: T): T {
	if (value && typeof value === 'object' && !Object.isFrozen(value)) {
		Object.freeze(value);
		for (const inner of Object.values(value)) deepFreeze(inner);
	}
	return value;
}
