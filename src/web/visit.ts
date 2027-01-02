// What a visit brings: a song in the address or from before the sign-in, or the one song the small editor kept in this
// browser. The host makes a file of it.
import { songFromLink } from '../shared/shareLink';

const PENDING = 'strdltn.pendingLink';
const LIGHT_SONG = 'strdltn.song';
const TAKEN = 'strdltn.songTaken';
/** The songs of other people have a folder of their own. */
const SHARED = 'shared';

export interface Song {
	text: string;
	folder: string;
}

export const sharedSong = (text: string): Song => ({ text, folder: SHARED });

/** Back from the page where the user says which repositories the editor may use. */
export const cameFromRelay = (): boolean => location.hash === '#git';

/** The song of the address, which is then made short again: a reload shows the user's own files. */
export function fromAddress(): { song?: Song; problem?: string } {
	const link = (cameFromRelay() ? '' : location.hash) || (sessionStorage.getItem(PENDING) ?? '');
	sessionStorage.removeItem(PENDING);
	if (location.hash) history.replaceState(history.state, '', location.pathname);
	try {
		const text = songFromLink(link);
		return text === undefined ? {} : { song: sharedSong(text) };
	} catch (error) {
		return { problem: `The song in this address was not opened: ${(error as Error).message}.` };
	}
}

/** Until `taken`, and the small editor's own copy stays as it is after it. */
export function fromLightEditor(): Song | undefined {
	const text = localStorage.getItem(LIGHT_SONG);
	return text?.trim() && !localStorage.getItem(TAKEN) ? { text, folder: '' } : undefined;
}

export const taken = (): void => localStorage.setItem(TAKEN, 'yes');
