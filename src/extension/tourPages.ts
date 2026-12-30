// Every page the guided tour can draw in, and every message those pages send. The views' own hosts keep their own
// listeners; this one only listens and posts the tour's message, so a view needs one line to take part: `setPage`
// (surface.ts) for the views, and the Strudel editor's page when it is ready (extension.ts).
import { disposable, type Disposable, type Page, type Place } from '#host';
import type { ToTourPage, TourView } from '../shared/tour';

export interface TourPage {
	view: TourView;
	page: Page;
	/** The song of a Strudel editor's page. */
	uri?: string;
}

type Listener = (page: TourPage, message: unknown) => void;

const VIEWS: readonly string[] = ['editor', 'devices', 'mixer', 'browser'] satisfies TourView[];
const isView = (view: string): view is TourView => VIEWS.includes(view);

export class TourPages {
	private readonly pages = new Map<Page, TourPage>();
	private readonly listeners = new Set<Listener>();

	/** A page of `view`. Again for the same one it only says ready: an editor's page is ready after every reload. */
	attach(view: string, shown: Page, uri?: Place): void {
		if (!isView(view)) return;
		const known = this.pages.get(shown);
		if (known) return void this.emit(known, { type: 'ready' });
		const page: TourPage = { view, page: shown, ...(uri ? { uri: uri.key } : {}) };
		this.pages.set(shown, page);
		shown.hear((message: unknown) => this.emit(page, message));
		this.emit(page, { type: 'ready' });
	}

	/** Every message of every page, the page's own `ready` included. */
	onMessage(listener: Listener): Disposable {
		this.listeners.add(listener);
		return disposable(() => this.listeners.delete(listener));
	}

	/** A message as a page of `view` (of the song `uri`, for the editor) sends it: for the API. False when no such page is open. */
	heard(view: TourView, message: unknown, uri?: Place): boolean {
		const page = this.all().find((p) => p.view === view && (view !== 'editor' || p.uri === uri?.toString()));
		if (page) this.emit(page, message);
		return !!page;
	}

	all(): TourPage[] {
		return [...this.pages.values()];
	}

	/** Posts to one page. A page that is gone is forgotten. */
	post(page: TourPage, message: ToTourPage): void {
		void page.page.post(message).then(() => page.page.gone && this.pages.delete(page.page));
	}

	private emit(page: TourPage, message: unknown): void {
		for (const listener of this.listeners) listener(page, message);
	}
}

/** The one registry: the hosts of the views attach their pages to it, the tour reads it. */
export const tourPages = new TourPages();
