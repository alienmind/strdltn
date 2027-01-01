// The views a phone went through, as steps of Back (back.ts). A change of view comes in pieces (the part of the page, the tab,
// the look of the song, some of them by way of the worker), so it counts once it stands still.
import type { Back } from './back';
import type { PhonePart, SongView } from './phone';

/** What fills the page. The tab and the view only for the song: behind another part they change unseen. */
export interface Place {
	part: PhonePart;
	tab?: number | undefined;
	view?: SongView | undefined;
}

const STILL_MS = 150;
/** A view that we went back to has this long to come. */
const RETURN_MS = 1500;
/** More steps than this are a long way out of the page. */
const MOST = 12;

const keyOf = ({ part, tab, view }: Place): string => [part, tab, view].join();

export class ViewHistory {
	private place: Place | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private returning = 0;
	private readonly steps: (() => void)[] = [];

	constructor(
		private readonly back: Back,
		/** The place in front; undefined while the page does not know it yet. */
		private readonly now: () => Place | undefined,
		/** Goes to a place. False: its file is closed. */
		private readonly go: (place: Place) => boolean,
	) {
		back.opening = () => this.flush();
	}

	/** What opens now lies over the place in front, so that comes first. */
	private flush(): void {
		if (this.timer === undefined || this.returning) return;
		clearTimeout(this.timer);
		this.settle();
	}

	/** Something of it changed, or may have. */
	changed(after = STILL_MS): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.settle(), after);
	}

	private settle(): void {
		this.timer = undefined;
		const now = this.now();
		if (!now) return;
		const before = this.place;
		if (before && keyOf(before) === keyOf(now)) return void (this.returning = 0);
		const wait = this.returning - Date.now();
		if (wait > 0) return this.changed(wait);
		this.returning = 0;
		this.place = now;
		// What the page shows by itself when it starts is not a way the user went.
		if (!before || navigator.userActivation?.hasBeenActive === false) return;
		this.steps.push(this.back.step(() => this.return(before)));
		if (this.steps.length > MOST) this.steps.shift()?.();
	}

	private return(place: Place): boolean {
		this.steps.pop();
		if (!this.go(place)) return false;
		this.place = place;
		this.returning = Date.now() + RETURN_MS;
		this.changed();
		return true;
	}
}
