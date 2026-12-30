// The keys of the Arrangement and the Session that act on the whole song, as in Live: Space plays and stops, Tab changes
// between the two views, Shift+Tab opens the clip. After Escape Tab is the browser's own, until
// another key, so the focus can leave the view.
import type { SongKey } from '../shared/arrangement.ts';

const FIELD = 'input, select, textarea, [contenteditable]';

/** Listens on `root`; a key that was one of these goes nowhere else. */
export function listenSongKeys(root: HTMLElement, press: (key: SongKey) => void): void {
	let leaving = false;
	let spaced = false;
	const key = (event: KeyboardEvent): SongKey | undefined => {
		if (event.ctrlKey || event.metaKey || event.altKey || (event.target as Element).closest(FIELD)) return undefined;
		if (event.key === ' ') return 'play';
		if (event.key === 'Tab' && !leaving) return event.shiftKey ? 'clip' : 'view';
		return undefined;
	};
	root.addEventListener('keydown', (event) => {
		const song = key(event);
		if (event.key !== 'Shift' && event.key !== 'Tab') leaving = event.key === 'Escape';
		spaced = song === 'play';
		if (!song) return;
		event.preventDefault();
		event.stopPropagation();
		if (!event.repeat) press(song);
	}, { capture: true });
	// A button in focus is pressed when Space comes up.
	root.addEventListener('keyup', (event) => {
		if (event.key === ' ' && spaced) event.preventDefault();
		spaced = false;
	}, { capture: true });
}
