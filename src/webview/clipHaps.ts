// What a clip editor draws: the notes of one part, asked of its evaluated pattern.
import { audible, pitchOf } from '../shared/arrangement';
import type { ClipHap, FromWebview } from '../shared/protocol';

interface Hap {
	whole: { begin: { valueOf(): number }; end: { valueOf(): number } };
	value: unknown;
	hasOnset?(): boolean;
}

export interface QueriedPattern {
	queryArc(begin: number, end: number, controls: { _cps: number }): Hap[];
}

const MAX_HAPS = 2000;

function clipHap(hap: Hap): ClipHap {
	const value = (hap.value && typeof hap.value === 'object' ? hap.value : { s: hap.value }) as { s?: unknown; n?: unknown; velocity?: unknown };
	const note = pitchOf(value);
	const sound = typeof value.s === 'string' ? (typeof value.n === 'number' ? `${value.s}:${value.n}` : value.s) : undefined;
	return {
		begin: Number(hap.whole.begin),
		end: Number(hap.whole.end),
		...(note === undefined ? {} : { note }),
		...(sound === undefined ? {} : { sound }),
		...(typeof value.velocity === 'number' ? { velocity: value.velocity } : {}),
	};
}

/**
 * What a part plays from cycle `from` for `cycles` cycles: every onset that makes a sound, with its pitch or its sound.
 * `pattern` is the part's of the last good evaluation, kept before upstream silences a muted part, so the piano roll
 * shows what the code plays, transforms after the string (`.fast`, `.add`, `.mask`) included.
 */
export function clipHaps(id: number, pattern: QueriedPattern | undefined, cps: number, from: number, cycles: number): Extract<FromWebview, { type: 'clipHaps' }> {
	if (!pattern) return { type: 'clipHaps', id };
	try {
		const haps = pattern.queryArc(from, from + cycles, { _cps: cps }).filter((hap) => hap?.hasOnset?.() && audible(hap.value));
		return { type: 'clipHaps', id, haps: haps.slice(0, MAX_HAPS).map(clipHap) };
	} catch (error) {
		return { type: 'clipHaps', id, error: (error as Error).message };
	}
}
