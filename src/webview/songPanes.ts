// The Arrangement and the Session in places of their own beside the song's page, which only the web editor has
// (src/web/frame.ts): there every view is an element of one page, so it hands this page the elements to draw in. Each is
// one more `ArrangementPanel`, fed by the same messages as the one in the viewport.
import { ArrangementPanel } from '../arrangement/panel';
import type { ArrangementMode, FromArrangement, ToArrangement } from '../shared/arrangement';

/** The places in sight. One that is missing shows nothing. */
export type PanePlaces = Partial<Record<ArrangementMode, HTMLElement>>;

/** What the web page around the views gives this one to draw in. */
export interface Places {
	panes?: PanePlaces;
	/** Where the strip of controls goes; `phone`: without the views, which have a bar of their own there. */
	strip?: { root: HTMLElement; phone: boolean };
}

/** What the page around the views says, never the host: it hands over elements, which no message of the host can. */
export function readPlaces(message: unknown): Places | undefined {
	const { type, places } = (message ?? {}) as { type?: unknown; places?: unknown };
	return type === 'places' && places && typeof places === 'object' ? (places as Places) : undefined;
}

export interface SongPanesOptions {
	post(message: FromArrangement, mode: ArrangementMode): void;
	state: { get(): unknown; set(value: unknown): void };
	/** Whether any of them shows: the host sends the song's parts only then. */
	onShown(shown: boolean): void;
}

export class SongPanes {
	private readonly panels = new Map<ArrangementMode, ArrangementPanel>();

	constructor(private readonly options: SongPanesOptions) {}

	set(places: PanePlaces): void {
		for (const mode of ['arrangement', 'session'] as const) {
			const root = places[mode];
			if (!root) {
				this.panels.get(mode)?.dispose();
				this.panels.delete(mode);
			} else if (!this.panels.has(mode)) this.panels.set(mode, new ArrangementPanel({ root, mode, state: this.options.state, post: (message) => this.options.post(message, mode) }));
		}
		this.sync();
	}

	/** Asks the host for all there is to draw: after a change of what shows, and for another song in the same page. */
	sync(): void {
		this.options.onShown(this.panels.size > 0);
		const [first] = this.panels.keys();
		if (first) this.options.post({ type: 'ready' }, first);
	}

	handle(message: ToArrangement): void {
		// The state is asked of the viewport's own panel.
		if (message.type !== 'report') for (const panel of this.panels.values()) panel.handle(message);
	}
}
