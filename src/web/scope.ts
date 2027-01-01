// What a view of the extension gets for `document` and `window`. The views were written for a page of their own. Here
// they share one: a view finds its elements in its own element first, its `body` is that element, and its messages, keys
// and timers are its own. Everything else is the real page's.

type Run = (event: Event) => void;
type Listener = Run | { handleEvent: Run };
interface Heard {
	type: string;
	listener: Listener;
	run: Run;
	target: EventTarget;
	options?: boolean | AddEventListenerOptions;
}

/** Keys reach the view that has the focus, as they reach only the frame that has it. */
const KEYS = new Set(['keydown', 'keyup', 'keypress', 'beforeinput', 'paste', 'copy', 'cut']);
const pageFrame = window.requestAnimationFrame;
/** Before a song's visuals put their own in its place. */
const nextFrame = pageFrame.bind(window);

const isMethod = (value: unknown): value is (...args: unknown[]) => unknown => typeof value === 'function' && !Object.hasOwn(value, 'prototype');

const captures = (options: boolean | AddEventListenerOptions | undefined): boolean => (typeof options === 'object' ? !!options.capture : !!options);

export interface ScopeOptions {
	root: HTMLElement;
	name: string;
	/** A song keeps its frames and timers when it is not seen: its sound goes on. */
	keeps: boolean;
	send(message: unknown): void;
}

export class Scope {
	/** What the view's script is called with. */
	readonly given: Record<string, unknown>;
	private readonly heard: Heard[] = [];
	private readonly timers = new Set<number>();
	private readonly held = new Map<number, FrameRequestCallback>();
	private readonly frames = new Map<number, number>();
	private frame = 0;
	private shown = true;
	private closed = false;
	private readonly sizes = new ResizeObserver(() => this.resized());

	constructor(private readonly options: ScopeOptions) {
		const { root } = options;
		root.tabIndex = -1;
		const listen = (target: EventTarget) => ({ addEventListener: this.add.bind(this, target), removeEventListener: this.remove.bind(this, target) });
		const onWindow = { ...listen(window), postMessage: (message: unknown) => setTimeout(() => this.receive(message)), dispatchEvent: (event: Event) => window.dispatchEvent(event) };
		const frames = options.keeps ? { requestAnimationFrame: (run: FrameRequestCallback) => window.requestAnimationFrame(run), cancelAnimationFrame: (id: number) => window.cancelAnimationFrame(id) } : { requestAnimationFrame: this.askFrame.bind(this), cancelAnimationFrame: this.dropFrame.bind(this) };
		const scopedDocument = this.proxy(document, { ...listen(document), ...this.elements(root) });
		// The song's visuals replace the page's requestAnimationFrame for Hydra: its `window` shows the real one.
		const scopedWindow = this.proxy(window, { ...onWindow, ...(options.keeps ? {} : frames), document: scopedDocument });
		const scopedNavigator = this.proxy(navigator, { requestMIDIAccess: () => Promise.reject(new Error('the page has the MIDI ports (midi.ts)')) });
		this.given = { document: scopedDocument, window: scopedWindow, navigator: scopedNavigator, IntersectionObserver: observerIn(scopedDocument, root), acquireVsCodeApi: () => this.api(), ...onWindow, ...frames, setTimeout: this.timer(window.setTimeout), setInterval: this.timer(window.setInterval) };
		this.sizes.observe(root);
	}

	receive(data: unknown): void {
		if (!this.closed) this.fire(new MessageEvent('message', { data }));
	}

	setShown(shown: boolean): void {
		if (this.shown === shown) return;
		this.shown = shown;
		this.fire(new Event('visibilitychange'));
		if (!shown) return;
		for (const [id, run] of this.held) this.frames.set(id, nextFrame(run));
		this.held.clear();
	}

	dispose(): void {
		this.closed = true;
		this.sizes.disconnect();
		for (const { type, run, target, options } of this.heard) target.removeEventListener(type, run, options);
		this.heard.length = 0;
		for (const id of this.timers) clearInterval(id);
		for (const id of this.frames.values()) cancelAnimationFrame(id);
		this.held.clear();
	}

	// ---- document and window

	private proxy<T extends object>(real: T, own: Record<string, unknown>): T {
		const bound = new Map<PropertyKey, unknown>();
		return new Proxy(real, {
			get: (_, key) => {
				if (typeof key === 'string' && Object.hasOwn(own, key)) return typeof own[key] === 'object' && own[key] instanceof Live ? own[key].read() : own[key];
				const value: unknown = Reflect.get(real, key, real);
				// What a song's visuals put there is given as it is; the page's own wants the real window, as every method.
				if (key === 'requestAnimationFrame') return value === pageFrame ? nextFrame : value;
				// A method of the page wants the real object as `this`. A class (`window.AudioContext`) stays as it is.
				if (!isMethod(value)) return value;
				if (!bound.has(key)) bound.set(key, value.bind(real) as unknown);
				return bound.get(key);
			},
			set: (_, key, value) => Reflect.set(real, key, value, real),
		});
	}

	private elements(root: HTMLElement): Record<string, unknown> {
		return {
			body: root,
			documentElement: root,
			scrollingElement: root,
			getElementById: (id: string) => root.querySelector(`#${CSS.escape(id)}`) ?? document.getElementById(id),
			querySelector: (selector: string) => root.querySelector(selector) ?? document.querySelector(selector),
			querySelectorAll: (selector: string) => root.querySelectorAll(selector),
			hasFocus: () => document.hasFocus() && root.contains(document.activeElement),
			hidden: new Live(() => !this.seen()),
			visibilityState: new Live(() => (this.seen() ? 'visible' : 'hidden')),
		};
	}

	private seen(): boolean {
		return this.shown && !document.hidden;
	}

	// ---- events

	private add(target: EventTarget, type: string, listener: Listener | null, options?: boolean | AddEventListenerOptions): void {
		if (!listener || this.closed || this.hears(target, type, listener, options)) return;
		const call: Run = (event) => (typeof listener === 'function' ? listener.call(target, event) : listener.handleEvent(event));
		const heard: Run = KEYS.has(type) ? (event) => this.has(event) && call(event) : call;
		const run: Run = typeof options === 'object' && options.once ? (event) => (this.remove(target, type, listener, options), heard(event)) : heard;
		this.heard.push({ type, listener, run, target, options });
		// A message comes from the host, through the scope, and never from the page.
		if (type !== 'message') target.addEventListener(type, run, options);
	}

	/** The page takes the same listener once. Each has a `run` of its own here, so the page cannot tell. */
	private hears(target: EventTarget, type: string, listener: Listener, options?: boolean | AddEventListenerOptions): boolean {
		return this.heard.some((one) => one.type === type && one.listener === listener && one.target === target && captures(one.options) === captures(options) && !(typeof one.options === 'object' && one.options.signal?.aborted));
	}

	private remove(target: EventTarget, type: string, listener: Listener | null, options?: boolean | EventListenerOptions): void {
		const at = this.heard.findIndex((one) => one.type === type && one.listener === listener && one.target === target && captures(one.options) === captures(options));
		if (at < 0) return;
		const [{ run }] = this.heard.splice(at, 1) as [Heard];
		target.removeEventListener(type, run, options);
	}

	/** The marks stand for the two window sizes the views' CSS asks for (scripts/web/scope.mjs). */
	private resized(): void {
		const { root } = this.options;
		root.toggleAttribute('data-low', root.clientHeight <= 320);
		root.toggleAttribute('data-narrow', root.clientWidth <= 420);
		this.fire(new Event('resize'));
	}

	/** An event of the scope itself, for the view's own listeners. */
	private fire(event: Event): void {
		for (const { type, run } of [...this.heard]) if (type === event.type) run(event);
	}

	private has(event: Event): boolean {
		const { root } = this.options;
		return root.contains(event.target as Node | null) || (event.target === document.body && root.dataset.front === 'true');
	}

	// ---- time

	/** The page's own timers, which end with the view. */
	private timer(start: (run: TimerHandler, ms?: number, ...args: unknown[]) => number) {
		return (run: TimerHandler, ms?: number, ...args: unknown[]): number => {
			const id = start.call(window, run, ms, ...args);
			if (!this.options.keeps) this.timers.add(id);
			return id;
		};
	}

	/** A view that is not seen draws nothing: its frames wait until it is back, as in a hidden frame. */
	private askFrame(run: FrameRequestCallback): number {
		const id = ++this.frame;
		const call: FrameRequestCallback = (now) => {
			this.frames.delete(id);
			if (!this.closed) run(now);
		};
		if (this.shown) this.frames.set(id, nextFrame(call));
		else this.held.set(id, call);
		return id;
	}

	private dropFrame(id: number): void {
		this.held.delete(id);
		cancelAnimationFrame(this.frames.get(id) ?? 0);
		this.frames.delete(id);
	}

	// ---- the view's line to its host

	private api() {
		const key = `strdltn.view.${this.options.name}`;
		const { send } = this.options;
		return {
			postMessage: (message: unknown) => send(message),
			getState: (): unknown => JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined,
			setState: (state: unknown) => {
				localStorage.setItem(key, JSON.stringify(state));
				return state;
			},
		};
	}
}

/** What is seen of a page (`root: document`) is what is seen of the view's element. */
function observerIn(scopedDocument: Document, root: HTMLElement): typeof IntersectionObserver {
	return class extends IntersectionObserver {
		constructor(run: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
			super(run, options.root === scopedDocument ? { ...options, root } : options);
		}
	};
}

/** A property that is read anew each time. */
class Live {
	constructor(readonly read: () => unknown) {}
}
