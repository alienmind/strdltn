// What a pattern function did, as pictures read it: the notes before and after the call as the engine played them
// (src/webview/lens.ts), and from those the cables of a move in time, the cycles that changed, what was laid over or
// thrown out, the numbers carried, the pieces of a sample. The page draws them (src/devices/components/lens.ts), so a
// picture is what the engine says and not a second guess of what the function should do.
//
// To change the behavior, add a case to lens.test.ts first.

/** One note, or one value, of a pattern. Times are in cycles from the start of the window asked for. */
export interface LensHap {
	b: number;
	e: number;
	/** What it is, for its color and its tooltip: a sound, a note's name, a number. */
	l: string;
	/** Its pitch as a MIDI number. */
	n?: number;
	/** The number it carries, for a pattern of plain numbers or the control that changed. */
	v?: number;
	pan?: number;
	/** How loud it is: gain times velocity. */
	g?: number;
	/** The part of the sample it plays, 0 to 1, and whether backwards. */
	from?: number;
	to?: number;
	/** Where in the code its atoms are: a note after a call has those it had before, and those of the call's own patterns. */
	at?: readonly number[];
	/** Its other controls as one text, only to see that one changed. */
	x?: string;
}

/** The notes around one call. */
export interface LensData {
	before: readonly LensHap[];
	after: readonly LensHap[];
	/** Cycles in the window. */
	cycles: number;
	/** The cycle of the song the window starts at; 0 when not said. */
	base?: number;
	/** What the call's own pattern says (the gate of `mask`, the restarts of `restart`, the place of `xfade`), where the picture needs it. */
	control?: readonly LensHap[];
	/** The call threw: what it said. */
	error?: string;
}

const NEAR = 1e-4;
const near = (a: number, b: number) => Math.abs(a - b) < NEAR;

/** Two notes that sound the same: when, how long, what, at which pitch, place and level. */
export function sameNote(a: LensHap, b: LensHap): boolean {
	return near(a.b, b.b) && near(a.e, b.e) && sameSound(a, b);
}

function sameSound(a: LensHap, b: LensHap): boolean {
	return a.l === b.l && a.n === b.n && a.v === b.v && a.pan === b.pan && a.g === b.g && a.from === b.from && a.to === b.to && a.x === b.x;
}

/** The haps that start in the first `cycles` cycles. */
export function within(haps: readonly LensHap[], cycles: number): LensHap[] {
	return haps.filter((h) => h.b >= -NEAR && h.b < cycles - NEAR);
}

export interface Cable {
	/** Where the note was, undefined for one the call made of nothing it was given. */
	from?: number;
	to: number;
	l: string;
}

/** Whether `after` can be `before` moved: every atom of the code that made the note before is in it, else its name is the same. */
function cameFrom(after: LensHap, before: LensHap): boolean {
	const { at } = after;
	return at?.length && before.at?.length ? before.at.every((a) => at.includes(a)) : before.l === after.l;
}

/**
 * Where each note after the call came from: the note before it of the same atoms of the code (else of the same name)
 * that no other took, the nearest in time.
 */
export function cables(data: LensData, cycles: number): Cable[] {
	const before = within(data.before, cycles);
	const taken = new Set<LensHap>();
	return within(data.after, cycles).map((hap) => {
		const same = before.filter((b) => cameFrom(hap, b));
		const free = same.filter((b) => !taken.has(b));
		const found = [...(free.length ? free : same)].sort((a, b) => Math.abs(a.b - hap.b) - Math.abs(b.b - hap.b))[0];
		if (found) taken.add(found);
		return { ...(found ? { from: found.b } : {}), to: hap.b, l: hap.l };
	});
}

/** For each cycle, whether the call changed what plays in it. */
export function changedCycles(data: LensData): boolean[] {
	const inCycle = (haps: readonly LensHap[], c: number) => haps.filter((h) => h.b >= c - NEAR && h.b < c + 1 - NEAR);
	return Array.from({ length: Math.floor(data.cycles) }, (_, c) => {
		const before = inCycle(data.before, c);
		const after = inCycle(data.after, c);
		return before.length !== after.length || !after.every((h) => before.some((b) => sameNote(b, h)));
	});
}

export type Fate = 'kept' | 'changed' | 'added' | 'gone';

/** Each note with what became of it: as it was, changed where it stood, laid over, or gone. */
export function fates(data: LensData, cycles: number): { hap: LensHap; fate: Fate }[] {
	const before = within(data.before, cycles);
	const after = within(data.after, cycles);
	const left = new Set(before);
	const take = (hap: LensHap, same: (b: LensHap) => boolean): boolean => {
		const found = [...left].find((b) => near(b.b, hap.b) && same(b));
		if (found) left.delete(found);
		return !!found;
	};
	const kept = after.map((hap) => ({ hap, fate: take(hap, (b) => sameNote(b, hap)) ? ('kept' as Fate) : undefined }));
	const rest = kept.map(({ hap, fate }) => ({ hap, fate: fate ?? (take(hap, () => true) ? 'changed' : 'added') }));
	return [...rest, ...[...left].map((hap) => ({ hap, fate: 'gone' as Fate }))];
}

/** A line of a function's numbers: held from each note to its end. */
export type Steps = { b: number; e: number; v: number }[];

/** The number a note carries that a function of numbers changes: its plain value, else its pitch, else its level. */
function carried(hap: LensHap, by: 'v' | 'n' | 'g'): number | undefined {
	return hap[by];
}

/** The numbers before and after, by the one the call changed (the pitch of `.add(note(12))`, the level of `.mul(gain(.5))`). */
export function numbers(data: LensData, cycles: number): { before: Steps; after: Steps; range: [number, number] } | undefined {
	const steps = (haps: readonly LensHap[], by: 'v' | 'n' | 'g'): Steps => within(haps, cycles).flatMap((h) => (carried(h, by) === undefined ? [] : [{ b: h.b, e: h.e, v: carried(h, by)! }]));
	const pairs = (['v', 'n', 'g'] as const).map((by) => ({ before: steps(data.before, by), after: steps(data.after, by) }));
	const differs = pairs.find(({ before, after }) => after.length && (before.length !== after.length || after.some((s, i) => !near(s.v, before[i]?.v ?? NaN))));
	const found = differs ?? pairs.find(({ after }) => after.length);
	if (!found) return undefined;
	const all = [...found.before, ...found.after].map((s) => s.v);
	const lo = Math.min(...all);
	const hi = Math.max(...all);
	return { ...found, range: lo === hi ? [lo - 1, hi + 1] : [lo, hi] };
}

/** The pieces of the sample the notes play: across the time, up the sample. */
export function pieces(haps: readonly LensHap[], cycles: number): { b: number; e: number; from: number; to: number }[] {
	return within(haps, cycles).map((h) => ({ b: h.b, e: h.e, from: h.from ?? 0, to: h.to ?? 1 }));
}

/** A row for each pitch when the notes have one, else for each sound: how a lane stacks them, lowest first. */
export function rowsOf(...lanes: readonly (readonly LensHap[])[]): (hap: LensHap) => { row: number; rows: number } {
	const all = lanes.flat();
	const pitches = all.flatMap((h) => (h.n === undefined ? [] : [h.n]));
	if (pitches.length === all.length && pitches.length) {
		const lo = Math.min(...pitches);
		const rows = Math.max(4, Math.max(...pitches) - lo + 1);
		return (hap) => ({ row: (hap.n ?? lo) - lo, rows });
	}
	const names = [...new Set(all.map((h) => h.l))];
	return (hap) => ({ row: Math.max(0, names.indexOf(hap.l)), rows: Math.max(1, names.length) });
}

/** The pitch classes (0 is C) the notes play, for a keyboard. */
export function pitchClasses(haps: readonly LensHap[]): number[] {
	return [...new Set(haps.flatMap((h) => (h.n === undefined ? [] : [((Math.round(h.n) % 12) + 12) % 12])))].sort((a, b) => a - b);
}

/** The cycles after which the haps come again (1 to `cycles`): the length of the pattern, as far as the window shows it. */
export function periodOf(haps: readonly LensHap[], cycles: number): number {
	const inCycle = (c: number) => haps.filter((h) => h.b >= c - NEAR && h.b < c + 1 - NEAR);
	const again = (c: number, n: number) => {
		const [first, later] = [inCycle(c), inCycle(c + n)];
		return first.length === later.length && first.every((h) => later.some((l) => sameNote({ ...h, b: h.b + n, e: h.e + n }, l)));
	};
	for (let n = 1; n < cycles; n++) if (Array.from({ length: cycles - n }, (_, c) => c).every((c) => again(c, n))) return n;
	return cycles;
}

/**
 * The `count` cycles of `data` a picture shows when the song is `at` cycles into the window: the group the song is in, so
 * the picture stands still while the song goes through it. The first ones with no `at`.
 */
export function windowAt(data: LensData, count: number, at?: number): LensData {
	const last = Math.max(0, data.cycles - count);
	const start = at === undefined || at < 0 || at >= data.cycles ? 0 : Math.min(last, Math.floor(at / count) * count);
	const cut = (haps: readonly LensHap[]) => haps.filter((h) => h.b >= start - NEAR && h.b < start + count - NEAR).map((h) => ({ ...h, b: h.b - start, e: h.e - start }));
	return { ...data, before: cut(data.before), after: cut(data.after), cycles: count, base: (data.base ?? 0) + start, ...(data.control ? { control: cut(data.control) } : {}) };
}

/** The hap that sounds at `at`, the last to start when several do. */
export function hapAt(haps: readonly LensHap[], at: number): LensHap | undefined {
	return haps.filter((h) => h.b <= at + NEAR && at < h.e - NEAR).sort((a, b) => b.b - a.b)[0];
}

/** How loud each side of `xfade` is at a place of the fader, and so how much of the right one is heard, all 0 to 1. */
export function fadeOf(place: number): { left: number; right: number; share: number } {
	const gain = (p: number) => (p < 0.5 ? 1 : 1 - (p - 0.5) / 0.5);
	const at = Math.min(1, Math.max(0, place));
	const [left, right] = [gain(at), gain(1 - at)];
	return { left, right, share: right / (left + right) };
}

/** The fewest cycles (1, 2, 4 or 8) that show what the call does: up to the first cycle it changes and the one after. */
export function cyclesToShow(data: LensData, most = 4): number {
	const first = changedCycles(data).indexOf(true);
	const wanted = first < 0 ? 1 : first + 1;
	return Math.min(most, data.cycles, [1, 2, 4, 8].find((n) => n >= wanted) ?? 8);
}
