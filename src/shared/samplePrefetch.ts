// Which samples a stretch of the song will play, so they are fetched and decoded before their first hit and not on
// it: superdough 1.3.0 loads a sample on its first trigger, and a note whose sample is not decoded by its time is
// dropped ("skip hap: still loading", "loading sound ... took too long"). Pure: from the notes' values to one entry
// per sample; the page asks superdough which of them are loaded (src/webview/samplePrefetch.ts).

export interface SampleWant {
	/** The sound's name in superdough's sound map: `bank_s` when the note has a bank, lower case. */
	sound: string;
	/** The note's value, as superdough reads it to pick the file (`n`, and `note` for a pitched bank). */
	value: Record<string, unknown>;
}

/** One entry per sound and `n` (and pitch, which picks the file of a bank keyed by notes), in the order first played. */
export function samplesWanted(values: readonly unknown[]): SampleWant[] {
	const out: SampleWant[] = [];
	const seen = new Set<string>();
	for (const raw of values) {
		if (!raw || typeof raw !== 'object') continue;
		const value = raw as Record<string, unknown>;
		const { s, bank } = value;
		if (typeof s !== 'string' || !s || ['-', '~', '_'].includes(s)) continue;
		const sound = (typeof bank === 'string' && bank ? `${bank}_${s}` : s).toLowerCase();
		const key = `${sound}|${String(value.n ?? 0)}|${String(value.note ?? value.freq ?? '')}`;
		if (seen.has(key)) continue;
		seen.add(key);
		out.push({ sound, value });
	}
	return out;
}
