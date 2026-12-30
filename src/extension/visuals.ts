import { type Log, type On, type Page, Signal, type View, views } from '#host';

/** What a Session needs of the place its page lives: an editor tab, or the Visuals view of the panel. */
export interface SessionSurface {
	readonly page: Page;
	/** The user works in this editor tab. A view of the panel never is the active one. */
	readonly active: boolean;
	readonly visible: boolean;
	readonly onSight: On<void>;
	readonly onClose: On<void>;
	reveal(options?: { quietly?: boolean }): void;
	close(): void;
}

export const VISUALS_VIEW = 'strdltn.visuals';

/** How long after the page was emptied a message of the old page may still arrive. */
const SILENCE_SETTLE_MS = 1000;
/** The view between two stages: no page, so no engine. */
const IDLE = 'The stage of a song in the Text editor plays here: press Ctrl+Enter in a .strudel file opened as text.';

/**
 * strdltn::Visuals, in the panel next to the Mixer and Devices: the stage of the native
 * editor (its visuals, widgets and engine) plays here. It used to open as an editor tab in a
 * group split off under the code, which was out of place. One
 * view, so one stage at a time: the stage of another file takes the view over, and the one
 * before stops.
 */
export class VisualsView {
	private view?: View;
	private waiting: ((view: View) => void)[] = [];
	private current?: VisualsSurface;
	/** What the page in the view said last, whoever owns it: its scheduler runs, and when it last posted its clock. */
	private heard: { started: boolean; clockAt?: number } = { started: false };
	/** When the page was last emptied: a clock already on its way from the old page is not a page that plays. */
	private silencedAt = 0;

	constructor(private readonly output: Log) {}

	fill(view: View): void {
		this.view = view;
		view.page.hear((message: unknown) => this.listen(message));
		view.onClose(() => {
			if (this.view === view) this.view = undefined;
			this.current?.release(false);
		});
		for (const resolve of this.waiting.splice(0)) resolve(view);
	}

	/** What the page in the view does, for the integration test: a stage owns it, its scheduler runs, how old its last clock is. */
	page(): { owned: boolean; started: boolean; clockAgeMs?: number } {
		const { started, clockAt } = this.heard;
		return { owned: !!this.current, started, ...(clockAt === undefined ? {} : { clockAgeMs: Date.now() - clockAt }) };
	}

	private listen(message: unknown): void {
		if (typeof message !== 'object' || message === null || !('type' in message)) return;
		// A message still on its way from the page just emptied: that page is gone.
		if (!this.current && Date.now() - this.silencedAt < SILENCE_SETTLE_MS) return;
		if (message.type === 'clock') this.heard = { ...this.heard, clockAt: Date.now() };
		if (message.type === 'state' && 'state' in message) {
			const state = message.state;
			this.heard = { ...this.heard, started: typeof state === 'object' && state !== null && 'started' in state && state.started === true };
		}
		// The safety net: a page that plays with no stage to own it could never be stopped.
		if (this.current || !(this.heard.started || message.type === 'clock')) return;
		this.output.line('[engines] strdltn::Visuals played with no stage to own it: its page is emptied');
		this.silence();
	}

	/** The page in the view goes, and its engine with it. The view stays, empty until the next stage takes it. */
	private silence(): void {
		this.heard = { started: false };
		this.silencedAt = Date.now();
		if (this.view) this.view.page.empty(IDLE);
	}

	/** The view for a new stage. The stage that had it is released first. Showing a view the first time takes the focus: the caller gives it back. */
	async take(): Promise<SessionSurface> {
		this.current?.release();
		let view = this.view;
		if (!view) {
			const resolved = new Promise<View>((resolve) => this.waiting.push(resolve));
			// A view that was never shown is only made by showing it.
			await views.reveal(VISUALS_VIEW);
			view = await resolved;
		}
		view.reveal();
		// A stage that ends empties the page: its engine must not play on with nothing that can stop it.
		const surface = new VisualsSurface(view, (viewAlive) => {
			if (this.current === surface) this.current = undefined;
			if (viewAlive) this.silence();
		});
		this.current = surface;
		return surface;
	}
}

/** One stage's lease of the Visuals view. Disposing it ends the stage, not the view. */
class VisualsSurface implements SessionSurface {
	private readonly disposed = new Signal<void>();
	private released = false;
	readonly onClose = this.disposed.on;
	readonly onSight: On<void>;
	private readonly view: View;
	private readonly onRelease: (viewAlive: boolean) => void;

	constructor(view: View, onRelease: (viewAlive: boolean) => void) {
		this.view = view;
		this.onRelease = onRelease;
		this.onSight = view.onSight;
	}

	get page(): Page {
		return this.view.page;
	}

	get active(): boolean {
		return false;
	}

	get visible(): boolean {
		return !this.released && this.view.visible;
	}

	reveal(): void {
		if (!this.released) this.view.reveal();
	}

	close(): void {
		this.release();
	}

	/** Ends the stage's lease. `viewAlive` is false when the view itself went away, with its page. */
	release(viewAlive = true): void {
		if (this.released) return;
		this.released = true;
		this.onRelease(viewAlive);
		this.disposed.fire();
		this.disposed.dispose();
	}
}
