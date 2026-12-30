// Where the page keeps the text. The song of the user stays in localStorage. A song from a link is somebody else's: it
// lives in this tab only (sessionStorage) and never replaces the user's own, until they keep it.
const OWN = 'strdltn.song';
const FROM_LINK = 'strdltn.linkedSong';
/** Written by the sign-in page: going to Google and back loses the part of the address behind the `#`. */
const PENDING_LINK = 'strdltn.pendingLink';

export type Origin = 'own' | 'link';

export interface StoredSong {
	text: string;
	origin: Origin;
}

export class SongStore {
	private readonly own: Storage;
	private readonly tab: Storage;

	constructor(own: Storage = localStorage, tab: Storage = sessionStorage) {
		this.own = own;
		this.tab = tab;
	}

	/** The link the user came with before they signed in, once. */
	takePendingLink(): string {
		const link = this.tab.getItem(PENDING_LINK) ?? '';
		this.tab.removeItem(PENDING_LINK);
		return link;
	}

	load(): StoredSong | undefined {
		const linked = this.tab.getItem(FROM_LINK);
		if (linked !== null) return { text: linked, origin: 'link' };
		const own = this.own.getItem(OWN);
		return own === null ? undefined : { text: own, origin: 'own' };
	}

	/** Throws when the browser's storage is full. */
	save(song: StoredSong): void {
		if (song.origin === 'link') return this.tab.setItem(FROM_LINK, song.text);
		this.own.setItem(OWN, song.text);
		this.tab.removeItem(FROM_LINK);
	}

	get ownSong(): string | undefined {
		return this.own.getItem(OWN) ?? undefined;
	}
}
