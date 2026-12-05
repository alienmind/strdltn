// Stack members as parts in the engine (src/shared/songParts.ts): each member of a song's `stack(...)` marks its notes
// with its place, so the Arrangement can sample a member alone from the part's one pattern. Only the `stack` the song
// itself calls is wrapped (the global of the evaluation scope); upstream's own functions (`layer`, `superimpose`) call
// their imported `stack` and are not touched. A nested stack marks its notes first and the outer one after, so the
// last place of the list is the member of the outermost stack, which is the part's.
import type { BarActivity, ChainActivity } from '../shared/arrangement.ts';
import { audible, MAX_HITS_PER_BAR } from '../shared/arrangement.ts';
import { songParts } from '../shared/songParts.ts';

/** The key the places go under in a note's value. */
export const STACK_KEY = 'strdltnStack';

type AnyPattern = { withValue: (f: (value: unknown) => unknown) => AnyPattern };
type StackFn = ((...members: unknown[]) => AnyPattern) & { strdltnWrapped?: boolean };

/** Wraps the evaluation scope's `stack` once, so that each member's notes carry its place. */
export function tagStacks(scope: Record<string, unknown>, reify: (value: unknown) => AnyPattern): void {
	const original = scope.stack as StackFn | undefined;
	if (typeof original !== 'function' || original.strdltnWrapped) return;
	const wrapped: StackFn = (...members: unknown[]) =>
		original(
			...members.map((member, place) => {
				const pattern = reify(member);
				return pattern.withValue((value) => (value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as object), [STACK_KEY]: [...(((value as Record<string, unknown>)[STACK_KEY] as number[]) ?? []), place] } : value));
			}),
		);
	wrapped.strdltnWrapped = true;
	scope.stack = wrapped;
}

/** The member a note belongs to: the last place it carries, or undefined. */
export function memberOf(value: unknown): number | undefined {
	const places = value && typeof value === 'object' ? (value as Record<string, unknown>)[STACK_KEY] : undefined;
	return Array.isArray(places) && places.length ? Number(places.at(-1)) : undefined;
}

type Hap = { hasOnset?: () => boolean; value: unknown; whole: { begin: unknown } };

/**
 * One bar of a part's haps, counted for the part and, when it is a stack of `members`, for each member: the bars go
 * into `out` under the part's key and `<key>/<place>`.
 */
export function countBar(haps: Hap[], bar: number, key: string, members: number, out: Map<string, BarActivity[]>, pitchOf: (value: unknown) => number | undefined): void {
	const bars = new Map<string, BarActivity>();
	const add = (k: string, hap: Hap) => {
		let entry = bars.get(k);
		if (!entry) bars.set(k, (entry = { bar, count: 0, hits: [] }));
		entry.count++;
		if (entry.hits.length >= MAX_HITS_PER_BAR) return;
		const p = pitchOf(hap.value);
		const t = Math.round((Number(hap.whole.begin) - bar) * 1000) / 1000;
		entry.hits.push(p === undefined ? { t } : { t, p: Math.round(p * 10) / 10 });
	};
	for (const hap of haps) {
		if (!hap?.hasOnset?.() || !audible(hap.value)) continue;
		add(key, hap);
		const place = members > 1 ? memberOf(hap.value) : undefined;
		if (place !== undefined && place < members) add(`${key}/${place}`, hap);
	}
	for (const [k, entry] of bars) out.get(k)?.push(entry);
}

/** The activity of each key of `out`, in the order of the keys. */
export function activities(out: Map<string, BarActivity[]>, failed: Set<string>): ChainActivity[] {
	return [...out].map(([chain, bars]) => (failed.has(chain) ? { chain, bars: [], failed: true } : { chain, bars }));
}

/** How many members each stack part has, by its chain's engine key: what `countBar` splits a part's notes into. */
export function memberCounts(code: string): Map<string, number> {
	const out = new Map<string, number>();
	for (const part of songParts(code)) {
		if (part.place === undefined) continue;
		const key = part.key.slice(0, part.key.lastIndexOf('/'));
		out.set(key, Math.max(out.get(key) ?? 0, part.place + 1));
	}
	return out;
}
