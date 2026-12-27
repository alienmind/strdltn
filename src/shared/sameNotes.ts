// Whether two versions of a song play the same notes: every note's time and every value it carries (sound, pitch, gain,
// effects). A song is rewritten only when this says yes (src/shared/reorganize.ts).

/** A note as the engine gives it: its times in cycles and its value. */
export interface PlayedValue {
	begin: number;
	end: number;
	value: unknown;
}

const round = (x: number) => Math.round(x * 1e6) / 1e6;

/** A value as text that is the same for equal values: keys sorted, numbers to 6 decimals, our own `strdltn...` keys left out. */
function valueKey(value: unknown): string {
	if (typeof value === 'number') return String(round(value));
	if (Array.isArray(value)) return `[${value.map(valueKey).join()}]`;
	if (value && typeof value === 'object') {
		const entries = Object.entries(value).filter(([key]) => !key.startsWith('strdltn'));
		return `{${entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([key, item]) => `${key}:${valueKey(item)}`).join()}}`;
	}
	return JSON.stringify(value) ?? 'undefined';
}

/** The notes as counted texts, whatever their order. */
export function noteCounts(notes: readonly PlayedValue[], into = new Map<string, number>()): Map<string, number> {
	for (const note of notes) {
		const key = `${round(note.begin)} ${round(note.end)} ${valueKey(note.value)}`;
		into.set(key, (into.get(key) ?? 0) + 1);
	}
	return into;
}

/** How many notes only `a` or only `b` has. */
export function noteDifference(a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>): number {
	let count = 0;
	for (const key of new Set([...a.keys(), ...b.keys()])) count += Math.abs((a.get(key) ?? 0) - (b.get(key) ?? 0));
	return count;
}
