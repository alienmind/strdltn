// How late a MIDI note played into a part is: from the note-on the extension host read off the port to the moment
// the engine has its sound scheduled, and to the moment that sound reaches the speakers. Kept in the engine for the
// last notes, written to the song's log every LOG_EVERY notes and into `strdltn: Diagnostics`. See "MIDI in the Rack"
// in doc/ARCHITECTURE.md. Pure, for the unit tests.
import { must } from './must.ts';

/** The notes a summary covers. */
const KEEP = 64;
/** A summary in the song's log after this many notes. */
export const LOG_EVERY = 32;

export interface LatencySummary {
	count: number;
	median: number;
	p95: number;
	max: number;
}

/** The last KEEP measures of one stretch, in ms. */
export class LatencyStats {
	private readonly samples: number[] = [];
	private total = 0;

	add(ms: number): void {
		if (!Number.isFinite(ms)) return;
		this.samples.push(ms);
		if (this.samples.length > KEEP) this.samples.shift();
		this.total++;
	}

	/** Every measure taken, also those no longer kept. */
	get count(): number {
		return this.total;
	}

	summary(): LatencySummary | undefined {
		if (!this.samples.length) return undefined;
		const sorted = [...this.samples].sort((a, b) => a - b);
		// Never empty here, and q is at most 1, so every index is inside.
		const at = (q: number) => must(sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))], 'a latency sample');
		return { count: sorted.length, median: at(0.5), p95: at(0.95), max: at(1) };
	}
}

const ms = (value: number) => `${Math.round(value)} ms`;

/**
 * One line for the log and Diagnostics. `scheduled`: host read the note -> the engine scheduled its sound. `heard`: host
 * read the note -> the sound at the speakers (the scheduled time plus the output latency of the audio device).
 */
export function latencyLine(scheduled: LatencySummary | undefined, heard: LatencySummary | undefined): string {
	if (!scheduled) return 'MIDI in latency: no note played into a part yet';
	const part = (name: string, s: LatencySummary) => `${name} median ${ms(s.median)}, p95 ${ms(s.p95)}, max ${ms(s.max)}`;
	return `MIDI in latency over the last ${scheduled.count} notes: ${part('to the sound scheduled', scheduled)}${heard ? `; ${part('to the speakers', heard)}` : ''}`;
}
