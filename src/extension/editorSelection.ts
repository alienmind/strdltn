// The cursors and selections of the host's text editor on a song, once they rest for a moment. The Rack and the Faders
// follow them; the Strudel editor's come from its page as `caret`.
import { disposable, type Disposable, type Song, texts } from '#host';

/** How long a cursor rests before it counts: not on every key, but soon enough to feel live. */
const REST_MS = 200;

export type SelectionRanges = { from: number; to: number }[];

export function onStrudelSelection(listener: (document: Song, ranges: SelectionRanges) => void): Disposable {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const subscription = texts.onSelect(({ song, selections }) => {
		clearTimeout(timer);
		timer = setTimeout(() => listener(song, selections.map(({ anchor, head }) => ({ from: anchor, to: head }))), REST_MS);
	});
	return disposable(() => {
		clearTimeout(timer);
		subscription.dispose();
	});
}
