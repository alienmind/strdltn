// The samples of drum pads on their way: what the page that fetches them says, for a notice. Pure but for a timer.
import { isFields, isIndex, isText } from './messageCheck.ts';

export interface PadLoad {
	/** One load, from its first report to its last. */
	id: string;
	/** What is loaded, in words: a sound, or a drum machine. */
	what: string;
	done: number;
	total: number;
	/** The sounds that did not come. */
	failed: string[];
}

export const isPadLoad = (value: unknown): value is PadLoad =>
	isFields(value) && isText(value.id) && isText(value.what) && isIndex(value.done) && isIndex(value.total) && Array.isArray(value.failed) && value.failed.every(isText);

/** A load that is over sooner says nothing: samples the browser has kept come at once. */
const SHOWN_AFTER_MS = 250;

/**
 * Waits for the load of every sound, each started already, and reports how far they are. Resolves to what each gave, in
 * order, undefined for one that failed.
 */
export async function trackPadLoad<T>(what: { id: string; what: string; sounds: readonly string[] }, loads: readonly Promise<T>[], report: (load: PadLoad) => void, after = SHOWN_AFTER_MS): Promise<(T | undefined)[]> {
	const total = loads.length;
	const failed: string[] = [];
	let done = 0;
	let shown = false;
	const say = () => report({ id: what.id, what: what.what, done, total, failed: [...failed] });
	const timer = setTimeout(() => {
		shown = true;
		say();
	}, after);
	const results = await Promise.all(loads.map((load, i) =>
		load.catch(() => {
			failed.push(what.sounds[i] ?? '');
			return undefined;
		}).finally(() => {
			done++;
			if (shown && done < total) say();
		})));
	clearTimeout(timer);
	if (shown || failed.length) say();
	return results;
}
