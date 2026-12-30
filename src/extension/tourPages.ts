// Every page the guided tour can draw in, and every message those pages send. The views' own hosts keep their own
// listeners; this one only listens and posts the tour's message, so a view needs one line to take part: `setPage`
// (surface.ts) for the views, and the Strudel editor's page when it is ready (extension.ts).
import { disposable, type Disposable } from '#host';
import * as vscode from 'vscode';
import type { ToTourPage, TourView } from '../shared/tour';

export interface TourPage {
	view: TourView;
	webview: vscode.Webview;
	/** The song of a Strudel editor's page. */
	uri?: string;
}

type Listener = (page: TourPage, message: unknown) => void;

const VIEWS: readonly string[] = ['editor', 'devices', 'mixer', 'browser'] satisfies TourView[];
const isView = (view: string): view is TourView => VIEWS.includes(view);

export class TourPages {
	private readonly pages = new Map<vscode.Webview, TourPage>();
	private readonly listeners = new Set<Listener>();

	/** A page of `view`. Again for the same webview it only says ready: an editor's page is ready after every reload. */
	attach(view: string, webview: vscode.Webview, uri?: vscode.Uri): void {
		if (!isView(view)) return;
		const known = this.pages.get(webview);
		if (known) return void this.emit(known, { type: 'ready' });
		const page: TourPage = { view, webview, ...(uri ? { uri: uri.toString() } : {}) };
		this.pages.set(webview, page);
		webview.onDidReceiveMessage((message: unknown) => this.emit(page, message));
		this.emit(page, { type: 'ready' });
	}

	/** Every message of every page, the page's own `ready` included. */
	onMessage(listener: Listener): Disposable {
		this.listeners.add(listener);
		return disposable(() => this.listeners.delete(listener));
	}

	/** A message as a page of `view` (of the song `uri`, for the editor) sends it: for the API. False when no such page is open. */
	heard(view: TourView, message: unknown, uri?: vscode.Uri): boolean {
		const page = this.all().find((p) => p.view === view && (view !== 'editor' || p.uri === uri?.toString()));
		if (page) this.emit(page, message);
		return !!page;
	}

	all(): TourPage[] {
		return [...this.pages.values()];
	}

	/** Posts to one page. A page whose webview is gone is forgotten: VS Code throws on a disposed webview. */
	post(page: TourPage, message: ToTourPage): void {
		try {
			void Promise.resolve(page.webview.postMessage(message)).catch(() => this.pages.delete(page.webview));
		} catch {
			// Disposed: the view was closed, there is nobody to tell.
			this.pages.delete(page.webview);
		}
	}

	private emit(page: TourPage, message: unknown): void {
		for (const listener of this.listeners) listener(page, message);
	}
}

/** The one registry: the hosts of the views attach their pages to it, the tour reads it. */
export const tourPages = new TourPages();
