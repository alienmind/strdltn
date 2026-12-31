// The pump meter of the Faders: each part's level jumps by a note's gain when the note sounds and then falls away.
// The engine page keeps the levels (src/webview/levelStream.ts); the math is here so it can be tested.

/** Seconds for a level to fall to half. */
export const HALF_LIFE = 0.12;

/** A note on its way to superdough, waiting for its moment on the audio clock. */
export interface PendingHit {
	chain: string;
	/** Audio time the note sounds, s. */
	at: number;
	level: number;
}

/** The hit of a note value: its part (the label key) and its gain times velocity, kept to 0..1.5. */
export function hitOf(value: unknown, chainKey: string, at: number): PendingHit | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const note = value as Record<string, unknown>;
	const gain = Number(note.gain ?? 1) * Number(note.velocity ?? 1);
	return { chain: String(note[chainKey] ?? ''), at, level: Math.max(0, Math.min(1.5, Number.isFinite(gain) ? gain : 1)) };
}

/**
 * Drops the levels of the parts no longer metered and returns the hits of the others. A hit of a dropped part would put
 * it back into `levels` when it sounds, and it would stay in every frame from then on.
 */
export function keepMetered(levels: Map<string, number>, pending: readonly PendingHit[], metered: (chain: string) => boolean): PendingHit[] {
	for (const chain of levels.keys()) if (!metered(chain)) levels.delete(chain);
	return pending.filter((hit) => metered(hit.chain));
}

/**
 * Advances `levels` to audio time `now`: decays every level since `last` (0 on the first step: no decay yet, levels
 * start at their hits), then lifts each part by the hits that are due. Returns the hits still in the future.
 */
export function stepLevels(levels: Map<string, number>, pending: readonly PendingHit[], now: number, last: number): PendingHit[] {
	const decay = last ? Math.pow(0.5, (now - last) / HALF_LIFE) : 0;
	for (const [chain, level] of levels) levels.set(chain, level * decay);
	const waiting: PendingHit[] = [];
	for (const hit of pending) {
		if (hit.at > now) waiting.push(hit);
		else levels.set(hit.chain, Math.max(levels.get(hit.chain) ?? 0, hit.level));
	}
	return waiting;
}
