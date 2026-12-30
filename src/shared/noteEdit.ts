// What the keys do to the picked notes of the piano roll (src/clip/roll.ts), as in Live's MIDI editor: longer and shorter,
// nudged, chopped, joined, put on the grid, louder, again after themselves. A note ends at its bar line, for one cycle of
// `< >` ends there (`fitBar`). `snap`: grid steps a bar.
import type { RollNote } from './pianoroll.ts';

export interface Picked {
	notes: RollNote[];
	selected: Set<number>;
}

const EPS = 1e-9;
const SHORTEST = 1 / 64;

/** A note ends at its bar line: one cycle of `< >` ends there. */
export const fitBar = (n: RollNote): RollNote => ({ ...n, length: Math.max(SHORTEST, Math.min(n.length, Math.floor(n.start + EPS) + 1 - n.start)) });

export function changePicked({ notes, selected }: Picked, change: (note: RollNote) => RollNote): Picked {
	return { notes: notes.map((note, i) => (selected.has(i) ? fitBar(change(note)) : note)), selected };
}

/** The picked notes give way to `made`, which are picked then. A note that starts where one of them starts, on the same pitch, gives way too. */
function replaced({ notes, selected }: Picked, made: RollNote[], keep = false): Picked {
	const same = (a: RollNote, b: RollNote) => Math.abs(a.start - b.start) < EPS && a.pitch === b.pitch;
	const rest = notes.filter((note, i) => (keep || !selected.has(i)) && !made.some((one) => same(one, note)));
	return { notes: [...rest, ...made.map(fitBar)], selected: new Set(made.map((_, i) => rest.length + i)) };
}

const pickedNotes = ({ notes, selected }: Picked) => notes.filter((_, i) => selected.has(i));

/** Ctrl+E: every picked note in pieces of one grid step. */
export function chop(picked: Picked, snap: number): Picked {
	return replaced(
		picked,
		pickedNotes(picked).flatMap((note) => {
			const count = Math.max(1, Math.round(note.length * snap));
			return Array.from({ length: count }, (_, i) => ({ ...note, start: note.start + i / snap, length: Math.min(1 / snap, note.length - i / snap) }));
		}).filter(({ length }) => length > EPS),
	);
}

/** Ctrl+J: the picked notes of one pitch in one bar become one, from the first start to the last end. */
export function joinNotes(picked: Picked): Picked {
	const groups = new Map<string, RollNote>();
	for (const note of pickedNotes(picked).sort((a, b) => a.start - b.start)) {
		const key = `${note.pitch} ${Math.floor(note.start + EPS)}`;
		const first = groups.get(key);
		if (first) first.length = Math.max(first.length, note.start + note.length - first.start);
		else groups.set(key, { ...note });
	}
	return replaced(picked, [...groups.values()]);
}

/** Ctrl+U: every picked note starts on the grid; all of them when none is picked. */
export function quantizeNotes(picked: Picked, snap: number, cycles: number): Picked {
	const all = picked.selected.size ? picked.selected : new Set(picked.notes.map((_, i) => i));
	const { notes } = changePicked({ notes: picked.notes, selected: all }, (note) => ({ ...note, start: Math.min(cycles - 1 / snap, Math.round(note.start * snap) / snap) }));
	return { notes, selected: picked.selected };
}

/** Notes put in `by` bars later; what is behind the clip's end is left out. Undefined when none fits. */
export function pasteNotes(picked: Picked, copied: readonly RollNote[], by: number, cycles: number): Picked | undefined {
	const made = copied.map((note) => ({ ...note, start: note.start + by })).filter(({ start }) => start >= -EPS && start < cycles - EPS);
	return made.length ? replaced(picked, made, true) : undefined;
}

/** The bars from the first picked note to the end of the last, on whole grid steps: how far Ctrl+D goes on. */
export function spanOf(notes: readonly RollNote[], snap: number): { start: number; length: number } {
	const start = Math.floor(Math.min(...notes.map((n) => n.start)) * snap + EPS) / snap;
	const end = Math.ceil(Math.max(...notes.map((n) => n.start + n.length)) * snap - EPS) / snap;
	return { start, length: Math.max(1 / snap, end - start) };
}

/** Left and Right: the picked notes `by` bars on, together, never over an end of the clip. */
export function moveNotes(picked: Picked, by: number, cycles: number): Picked {
	const mine = pickedNotes(picked);
	const [first, last] = [Math.min(...mine.map((n) => n.start)), Math.max(...mine.map((n) => n.start + n.length))];
	const step = Math.max(-first, Math.min(cycles - last, by));
	return Math.abs(step) < EPS ? picked : changePicked(picked, (note) => ({ ...note, start: note.start + step }));
}

/** The next note in time from the picked one, or the one before it (`by` -1). */
export function neighbour({ notes, selected }: Picked, by: 1 | -1): number | undefined {
	const order = notes.map((_, i) => i).sort((a, b) => notes[a]!.start - notes[b]!.start || notes[a]!.pitch - notes[b]!.pitch);
	const at = order.findIndex((i) => selected.has(i));
	return at < 0 ? order[by === 1 ? 0 : order.length - 1] : order[Math.max(0, Math.min(order.length - 1, at + by))];
}
