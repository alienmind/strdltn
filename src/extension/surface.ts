import { type Disposable, type Page, type PageContent, type PageTab, Signal, type View, views } from '#host';
import { tourPages } from './tourPages';

/** The policy of a page that plays previews itself: samples from the network, and worklets. */
export const PREVIEWS = {
	'script-src': "'self' data: blob: 'unsafe-eval'",
	'worker-src': "'self' data: blob:",
	'connect-src': "'self' https: data: blob:",
	'media-src': "'self' https: data: blob:",
};

/** Loads one of the pages the guided tour can draw in. */
export function setPage(page: Page, content: PageContent): void {
	page.load(content);
	tourPages.attach(content.name, page);
}

/** A page that does not care where it is shown. `attach` gives it a place; the returned disposable takes it away. */
export interface Surface {
	attach(page: Page): Disposable;
}

export interface PlaceOptions {
	/** The view declared in package.json, which is the docked place. */
	viewId: string;
	/** The type of the editor tab, which is the floating place. */
	tabType: string;
	title: string;
	/** A context key, true while floating. The view's `when` hides the docked place with it. */
	contextKey: string;
	/** The page lives on while it is hidden, docked or floating. Off for a page that stops its own work while hidden. */
	keep: boolean;
	/** The tab opens next to the one in front. */
	beside?: boolean;
}

/**
 * Shows a `Surface` docked, as a view, or floating, as a tab that can go into a window of its own. One at a time: the surface has one page. A move makes a
 * new page, so a surface keeps its state on the host side and sends it again on `ready`.
 * See "Dock and float" in doc/ARCHITECTURE.md.
 */
export class Mount {
	private tab?: PageTab;
	private view?: View;
	private attached?: Disposable;
	private readonly visibility = new Signal<boolean>();
	private wasVisible = false;
	/** Fires with `visible` when the surface comes into sight or goes out of it, docked or floating. */
	readonly onDidChangeVisible = this.visibility.on;

	constructor(
		private readonly surface: Surface,
		private readonly options: PlaceOptions,
	) {
		views.flag(options.contextKey, false);
	}

	get floating(): boolean {
		return !!this.tab;
	}

	/** True while the surface can be seen, docked or floating. */
	get visible(): boolean {
		return this.tab?.visible ?? this.view?.visible ?? false;
	}

	/** The docked place. */
	fill(): Disposable {
		return views.fill(this.options.viewId, (view) => this.docked(view), { keep: this.options.keep });
	}

	private docked(view: View): void {
		this.view = view;
		view.onSight(() => this.sayVisible());
		view.onClose(() => {
			if (this.view !== view) return;
			this.view = undefined;
			if (!this.tab) this.drop();
		});
		// The view is hidden while floating, but the host may still make it once.
		if (!this.tab) this.use(view.page);
		// A view made in sight sends no change of visibility: say it here.
		this.sayVisible();
	}

	/** Takes the surface out of the panel into an editor tab, and that tab into a new window when `window` is set. */
	async float(window = true): Promise<void> {
		if (!this.tab) {
			const { tabType: kind, title, beside, keep } = this.options;
			const tab = views.tab({ kind, title, beside, keep });
			this.tab = tab;
			this.use(tab.page);
			tab.onSight(() => this.sayVisible());
			// A new tab is in sight without a change of view state.
			queueMicrotask(() => this.sayVisible());
			tab.onClose(() => {
				if (this.tab !== tab) return;
				this.tab = undefined;
				this.drop();
				if (this.view) this.use(this.view.page);
				this.sayVisible();
				this.setFloating(false);
			});
			this.setFloating(true);
		}
		this.tab.reveal();
		if (window) await views.popOut();
	}

	/** Docks the surface, or floats it into an editor tab, in a new window for `float`. */
	async move(where: 'float' | 'tab' | 'dock'): Promise<void> {
		if (where === 'dock') await this.dock();
		else await this.float(where === 'float');
	}

	/**
	 * Brings the surface to the front without taking the focus, so typing goes on in the
	 * editor. A view that was never opened is not here yet: the host opens it.
	 */
	async reveal(): Promise<void> {
		// Already in sight: nothing to do. Seen in the integration test: revealing on every
		// Play took the keyboard focus from the Strudel editor, and the first keys typed after
		// Play were lost. Skipping the reveal when visible fixed it; whether the reveal alone
		// takes the focus was not isolated.
		if (this.tab) return this.tab.visible ? undefined : this.tab.reveal({ quietly: true });
		if (this.view) return this.view.visible ? undefined : this.view.reveal();
		await views.reveal(this.options.viewId, { quietly: true });
	}

	/** Puts the surface back into its view. Closing the floating tab does the same. */
	async dock(): Promise<void> {
		const { tab } = this;
		this.tab = undefined;
		this.drop();
		tab?.close();
		// A view that kept its page while hidden is not resolved again: give it the surface here.
		if (this.view) this.use(this.view.page);
		this.setFloating(false);
		await views.reveal(this.options.viewId);
		this.sayVisible();
	}

	/** A tab's view state also changes with the focus: only a change of sight is said. */
	private sayVisible(): void {
		if (this.visible === this.wasVisible) return;
		this.wasVisible = this.visible;
		this.visibility.fire(this.wasVisible);
	}

	private use(page: Page): void {
		this.drop();
		this.attached = this.surface.attach(page);
	}

	private drop(): void {
		this.attached?.dispose();
		this.attached = undefined;
	}

	private setFloating(on: boolean): void {
		views.flag(this.options.contextKey, on);
	}
}
