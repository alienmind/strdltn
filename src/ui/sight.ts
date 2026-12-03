// Which elements of a page can be seen now: in the page's own viewport and not cut away by a scrolling box above
// them (the column of Racks, a Rack's row of cards), nor hidden (display: none: a folded card, a folded Rack).
//
// The root is the page's document, not the default (the top window's viewport). A webview is an iframe in an iframe
// of the workbench, in another process; with the default root, Chromium works the intersection out through every
// frame above, and the page has no say in that. The view's own viewport is what the user sees of the page, and a
// view that is not shown is `document.hidden`, which each user of this checks.
export class Sight {
	private readonly seen = new Set<Element>();
	private readonly observer: IntersectionObserver;

	/** `changed` runs after each batch of changes. */
	constructor(changed: () => void) {
		this.observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) this.seen.add(entry.target);
					else this.seen.delete(entry.target);
				}
				changed();
			},
			{ root: document },
		);
	}

	watch(node: Element): void {
		this.observer.observe(node);
	}

	forget(node: Element): void {
		this.observer.unobserve(node);
		this.seen.delete(node);
	}

	has(node: Element): boolean {
		return this.seen.has(node);
	}

	/** Whether any element watched is in sight. */
	any(): boolean {
		return this.seen.size > 0;
	}

	/** Stops watching every element: the owner goes. */
	disconnect(): void {
		this.observer.disconnect();
		this.seen.clear();
	}
}
