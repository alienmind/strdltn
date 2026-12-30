// The clip editor's place: the clip window over the central viewport of the song's Strudel editor page
// (src/webview/clipWindow.ts), one at a time, as Live has one clip view. The clip host (clips.ts) talks to it as
// to any `ClipSurface`; the page mounts the editor (src/clip/editor.ts) when it is opened and drops it when it is closed.
import type { FromClip, FromClipPopup, ToClipPopup } from '../shared/clipView';
import type { ClipSurface } from './clipTab';
import type { SessionSurface } from './visuals';

/** The Strudel editor's page of a song, as the popup needs it. */
export interface ClipPage {
	readonly panel: Pick<SessionSurface, 'visible' | 'reveal'>;
	clipEditor(message: ToClipPopup): void;
}

interface Open {
	page: ClipPage;
	title: string;
	chain: number;
	clip?: string;
	message: ((message: FromClip) => void)[];
	close: (() => void)[];
}

const opening = ({ title, chain, clip }: Open): ToClipPopup => ({ type: 'clipEditorOpen', title, chain, ...(clip === undefined ? {} : { clip }) });

export class ClipSlot {
	private current?: Open;

	/** Opens the editor of chain `chain` of the code over `page`, closing the one that was open on another page. */
	open(page: ClipPage, title: string, chain: number, clip?: string): ClipSurface {
		// The same page takes the new editor in the window it shows already.
		this.closeCurrent(this.current?.page !== page);
		const open: Open = { page, title, chain, ...(clip === undefined ? {} : { clip }), message: [], close: [] };
		this.current = open;
		page.clipEditor(opening(open));
		page.panel.reveal();
		const isOpen = () => this.current === open;
		return {
			post: (message) => {
				if (isOpen()) page.clipEditor({ type: 'clipEditor', message });
			},
			reveal: () => {
				if (isOpen()) page.panel.reveal();
			},
			get visible() {
				return isOpen() && page.panel.visible;
			},
			onMessage: (listener) => open.message.push(listener),
			onClose: (listener) => open.close.push(listener),
			close: () => {
				if (isOpen()) this.closeCurrent(true);
			},
		};
	}

	/** A message of a page's popup. One from a page that no longer holds the editor is dropped. */
	fromPage(page: ClipPage, message: FromClipPopup): void {
		if (this.current?.page !== page) return;
		if (message.type === 'clipEditor') for (const listener of this.current.message) listener(message.message);
		else this.closeCurrent(false);
	}

	/** The page loaded again (a reload of the webview): it gets the open editor back, which then asks for its model. */
	pageReady(page: ClipPage): void {
		if (this.current?.page === page) page.clipEditor(opening(this.current));
	}

	/** The page closed: so did the editor on it. */
	pageGone(page: ClipPage): void {
		if (this.current?.page === page) this.closeCurrent(false);
	}

	private closeCurrent(tellPage: boolean): void {
		const open = this.current;
		if (!open) return;
		this.current = undefined;
		if (tellPage) open.page.clipEditor({ type: 'clipEditorClose' });
		for (const listener of open.close) listener();
	}
}
