// The views of the extension on the page: each is an element of its own, filled by the view's script (scope.ts) when the
// host asks for it.
import type { ToShell } from '../host/web/protocol';
import { el } from '../ui/dom';
import type { Host } from './host';
import { isTouch } from '../ui/touch';
import { Scope } from './scope';

type Mount = Extract<ToShell, { type: 'mount' }>;
type Script = (given: Record<string, unknown>) => unknown;

/** One mounted view. What the host says before its script is there waits. */
class View {
	readonly root: HTMLElement;
	private scope: Scope | undefined;
	private waiting: unknown[] | undefined = [];
	private shown = true;
	private closed = false;

	constructor(
		private readonly host: Host,
		readonly mounted: Mount,
	) {
		this.root = el('div', `view view-${mounted.script} vscode-dark`);
		this.root.innerHTML = mounted.body;
	}

	async load(): Promise<void> {
		const { script, webview, place } = this.mounted;
		const [{ default: run }] = (await Promise.all([import(new URL(`${script}.js`, document.baseURI).href), styles(script)])) as [{ default: Script }, void];
		if (this.closed) return;
		this.scope = new Scope({ root: this.root, name: this.mounted.view, keeps: place === 'song', send: (message) => this.host.post({ type: 'view', webview, message }) });
		this.scope.setShown(this.shown || place === 'song');
		run(this.scope.given);
		for (const message of this.waiting ?? []) this.scope.receive(message);
		this.waiting = undefined;
	}

	receive(message: unknown): void {
		if (this.waiting) this.waiting.push(message);
		else this.scope?.receive(message);
	}

	setShown(shown: boolean): void {
		this.shown = shown;
		if (this.mounted.place !== 'song') this.scope?.setShown(shown);
	}

	dispose(): void {
		this.closed = true;
		this.scope?.dispose();
		this.root.remove();
	}
}

const sheets = new Map<string, Promise<void>>();
function styles(name: string): Promise<void> {
	const known = sheets.get(name);
	if (known) return known;
	const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${name}.css` });
	const loaded = new Promise<void>((resolve, reject) => {
		link.addEventListener('load', () => resolve());
		link.addEventListener('error', () => reject(new Error(`${name}.css did not load`)));
	});
	document.head.append(link);
	sheets.set(name, loaded);
	return loaded;
}

export class Views {
	private readonly all = new Map<number, View>();

	/** `place`: puts a new view where it belongs. */
	constructor(host: Host, place: (mounted: Mount, root: HTMLElement) => void, failed: (problem: string) => void) {
		host.on('mount', (mounted) => {
			this.drop(mounted.webview);
			const view = new View(host, mounted);
			this.all.set(mounted.webview, view);
			place(mounted, view.root);
			view.load().catch((error: Error) => {
				console.error(error);
				failed(`${mounted.script}: ${error.message}`);
			});
		});
		host.on('post', ({ webview, message }) => this.all.get(webview)?.receive(message));
		host.on('dispose', ({ webview }) => this.drop(webview));
		document.addEventListener('pointerdown', ({ target }) => this.front(target as Element), { capture: true });
	}

	private drop(webview: number): void {
		this.all.get(webview)?.dispose();
		this.all.delete(webview);
	}

	/** The view that was used last takes the keys while nothing has the focus. */
	private front(target: Element): void {
		// The strip and the views beside the code belong to the song: the keys stay where they are.
		if (target.closest('.strip-place')) return;
		const front = target.closest('.view');
		if (front) for (const { root } of this.all.values()) root.dataset.front = String(root === front);
	}

	rootOf(webview: number | undefined): HTMLElement | undefined {
		return webview === undefined ? undefined : this.all.get(webview)?.root;
	}

	/** A message of the page itself for a view. */
	tell(webview: number | undefined, message: unknown): void {
		if (webview !== undefined) this.all.get(webview)?.receive(message);
	}

	/** The same, by the view's id. */
	tellNamed(view: string, message: unknown): void {
		[...this.all.values()].find(({ mounted }) => mounted.view === view)?.receive(message);
	}

	/** The element of a view at the side or below, by its id in package.json. */
	named(view: string): HTMLElement | undefined {
		return [...this.all.values()].find(({ mounted }) => mounted.view === view)?.root;
	}

	setShown(root: HTMLElement | undefined, shown: boolean): void {
		if (!root) return;
		root.hidden = !shown;
		[...this.all.values()].find((view) => view.root === root)?.setShown(shown);
	}

	focus(root: HTMLElement | undefined): void {
		if (!root) return;
		this.front(root);
		// On a touch screen the focus of the code opens the keyboard: there the first tap in it does.
		const code = isTouch() ? undefined : root.querySelector<HTMLElement>('.cm-content');
		if (!root.contains(document.activeElement)) (code ?? root).focus({ preventScroll: true });
	}
}
