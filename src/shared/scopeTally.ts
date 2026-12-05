// What the Faders view's host counts of the scope frames it passes on: for the integration test (frames, scopes in the
// last frame, each chain's last meter reading) and for a line in Output > strdltn every 2 seconds, so a flat scope can
// be told apart from one that gets no data. An investigation aid. Pure, for the unit tests.
import type { ScopeFrame } from './protocol.ts';

const LOG_MS = 2000;

export class ScopeTally {
	/** Frames passed on, how many scopes the last one had, and their chains: the engine meters the strips shown only. */
	frames = 0;
	lastScopes = 0;
	lastChains: string[] = [];
	/** The last meter reading of each chain, left and right in dBFS. */
	readonly meterPeaks: Record<string, [number | null, number | null]> = {};
	private peak = 0;
	private loggedAt = 0;
	private loggedFrames = 0;

	/** A frame of the song's scopes at `now` (ms). Returns the log line when its 2 seconds are up. */
	add(scopes: ScopeFrame[], now: number): string | undefined {
		this.frames++;
		this.lastScopes = scopes.length;
		this.lastChains = scopes.map((scope) => scope.chain);
		for (const scope of scopes) if (scope.peak) this.meterPeaks[scope.chain] = scope.peak;
		this.peak = Math.max(this.peak, ...scopes.map((scope) => scope.level));
		if (now - this.loggedAt <= LOG_MS) return undefined;
		const line = `mixer: levels ${this.frames - this.loggedFrames} frames in 2 s, chains ${scopes.map((scope) => scope.chain || '(song)').join(' ')}, peak ${this.peak.toFixed(3)}`;
		this.loggedAt = now;
		this.loggedFrames = this.frames;
		this.peak = 0;
		return line;
	}
}
