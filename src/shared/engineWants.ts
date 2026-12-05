import type { ToWebview } from './protocol.ts';

/**
 * What a song's engine page is asked to stream: the activity of its parts for an Arrangement or a Session, the meters
 * for a Faders view in sight that shows the song, the spectrum of the parts a Rack in sight shows. The page reads and
 * sends nothing that is not asked for. A page that becomes ready is told all of it at once.
 */
export class EngineWants {
	private activity = false;
	/** The parts the Faders show, metered with the whole mix; false: no meter is read. */
	private meters: string[] | false = false;
	private spectrum: string[] = [];

	private readonly post: (message: ToWebview) => void;
	private readonly ready: () => boolean;

	// Plain fields, not parameter properties: the unit tests run this file with Node's type stripping.
	constructor(post: (message: ToWebview) => void, ready: () => boolean) {
		this.post = post;
		this.ready = ready;
	}

	setActivity(on: boolean): void {
		if (this.activity === on) return;
		this.activity = on;
		if (this.ready()) this.post({ type: 'activity', on });
	}

	/** The labels of the parts whose strips a Faders view in sight shows (none: the Master alone); false for no meters. */
	setMeters(parts: string[] | false): void {
		if (metersKey(this.meters) === metersKey(parts)) return;
		this.meters = parts && [...parts];
		if (this.ready()) this.post(metersMessage(parts));
	}

	/** The parts (`$lead`, `$#0`) whose spectrum and wave the Racks in sight show. Empty stops it. */
	setSpectrum(parts: string[]): void {
		if (this.spectrum.join('\n') === parts.join('\n')) return;
		this.spectrum = [...parts];
		if (this.ready()) this.post({ type: 'spectrum', chains: parts });
	}

	/** The streams wanted now: what an engine that takes over the song's sound is told. */
	get streams(): { meters: string[] | false; spectrum: string[] } {
		return { meters: this.meters && [...this.meters], spectrum: [...this.spectrum] };
	}

	/** The page became ready: what is wanted of it now. */
	replay(activity: boolean, meters: string[] | false): void {
		this.activity = activity;
		this.meters = meters && [...meters];
		if (activity) this.post({ type: 'activity', on: true });
		if (meters) this.post(metersMessage(meters));
		if (this.spectrum.length) this.post({ type: 'spectrum', chains: this.spectrum });
	}
}

/** The `meters` message for the parts wanted, or for none. */
export function metersMessage(parts: string[] | false): Extract<ToWebview, { type: 'meters' }> {
	return parts ? { type: 'meters', on: true, parts: [...parts] } : { type: 'meters', on: false };
}

function metersKey(parts: string[] | false): string {
	return parts ? `on:${parts.join('\n')}` : 'off';
}
