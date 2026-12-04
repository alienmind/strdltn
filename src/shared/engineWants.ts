import type { ToWebview } from './protocol.ts';

/**
 * What a song's engine page is asked to stream: the activity of its parts for an Arrangement or a Session, the meters
 * for a Faders view in sight that shows the song, the spectrum of the parts a Rack in sight shows. The page reads and
 * sends nothing that is not asked for. A page that becomes ready is told all of it at once.
 */
export class EngineWants {
	private activity = false;
	private meters = false;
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

	setMeters(on: boolean): void {
		if (this.meters === on) return;
		this.meters = on;
		if (this.ready()) this.post({ type: 'meters', on });
	}

	/** The parts (`$lead`, `$#0`) whose spectrum and wave the Racks in sight show. Empty stops it. */
	setSpectrum(parts: string[]): void {
		if (this.spectrum.join('\n') === parts.join('\n')) return;
		this.spectrum = [...parts];
		if (this.ready()) this.post({ type: 'spectrum', chains: parts });
	}

	/** The streams wanted now: what an engine that takes over the song's sound is told. */
	get streams(): { meters: boolean; spectrum: string[] } {
		return { meters: this.meters, spectrum: [...this.spectrum] };
	}

	/** The page became ready: what is wanted of it now. */
	replay(activity: boolean, meters: boolean): void {
		this.activity = activity;
		this.meters = meters;
		if (activity) this.post({ type: 'activity', on: true });
		if (meters) this.post({ type: 'meters', on: true });
		if (this.spectrum.length) this.post({ type: 'spectrum', chains: this.spectrum });
	}
}
