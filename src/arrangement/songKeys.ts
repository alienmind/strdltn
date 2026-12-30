// Listens for the keys of the Arrangement and the Session that act on the whole song (src/shared/songKeys.ts has the
// table). After Escape Tab is the browser's own, until another key, so the focus can leave the view.
import { type SongKey, songKeyOf } from '../shared/songKeys.ts';

const FIELD = 'input, select, textarea, [contenteditable]';

/** Listens on `root`; a key that was one of these goes nowhere else. */
export function listenSongKeys(root: HTMLElement, press: (key: SongKey) => void): void {
	let leaving = false;
	let spaced = false;
	root.addEventListener('keydown', (event) => {
		const song = (event.target as Element).closest(FIELD) || (event.key === 'Tab' && leaving) ? undefined : songKeyOf(event);
		if (event.key !== 'Shift' && event.key !== 'Tab') leaving = event.key === 'Escape';
		spaced = song?.do === 'play';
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
