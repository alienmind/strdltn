// The notes of a melody clip at one pitch as steps, for a surface that shows them over its keys: a press puts a note of one
// step there or takes out the ones that start in it.
import type { RollNote } from '../pianoroll.ts';

/** Steps of a cycle: sixteenths, as a drum part starts with. */
export const NOTE_STEPS = 16;
const EPS = 1e-6;

/** How far before its step a note can start, in steps: as far as Nudge takes it. */
export const EARLY = 0.25;

/** The step of `rate` a cycle a note belongs to: the one it starts in, or the next one if it comes a little early. Not over a bar line, where its step would be in another bar. */
function stepOf({ start }: RollNote, rate: number): number {
	const own = Math.floor(start * rate + EPS);
	const near = Math.floor(start * rate + EARLY + EPS);
	return near % rate === 0 ? own : near;
}

/** 1 for each step a note of `pitch` starts in. */
export function noteSteps(notes: readonly RollNote[], pitch: number, cycles: number, rate: number = NOTE_STEPS): number[] {
	const starts = new Set(notes.filter((note) => note.pitch === pitch).map((note) => stepOf(note, rate)));
	return Array.from({ length: cycles * rate }, (_, step) => (starts.has(step) ? 1 : 0));
}

/** How hard the note of each step is played: 0 for one that is muted, 1 where there is none. */
export function noteVelocities(notes: readonly RollNote[], pitch: number, cycles: number, rate: number = NOTE_STEPS): number[] {
	const velocities = new Array<number>(cycles * rate).fill(1);
	for (const note of notes) if (note.pitch === pitch) velocities[stepOf(note, rate)] = note.velocity;
	return velocities;
}

export const isAt = (note: RollNote, pitch: number, step: number, rate: number): boolean => note.pitch === pitch && stepOf(note, rate) === step;

export function toggleNote(notes: readonly RollNote[], pitch: number, step: number, rate: number = NOTE_STEPS, velocity = 1): RollNote[] {
	const left = notes.filter((note) => !isAt(note, pitch, step, rate));
	if (left.length < notes.length) return left;
	return [...left, { start: step / rate, length: 1 / rate, pitch, velocity, chance: 1 }].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
}

/** The notes moved to the nearest of `grid` steps a cycle. `only`: those of one pitch. Of two that meet at one pitch the first stays. */
export function quantizedNotes(notes: readonly RollNote[], grid: number, only?: number): RollNote[] {
	const moved = notes.map((note) => {
		const start = Math.round(note.start * grid) / grid;
		// A note lasts to the end of its bar at most, so one that would go to the next bar stays on the last step.
		const last = Math.floor(note.start + EPS) + 1 - 1 / grid;
		return only === undefined || note.pitch === only ? { ...note, start: Math.min(start, last) } : note;
	});
	const fits = (note: RollNote) => ({ ...note, length: Math.min(note.length, Math.floor(note.start + EPS) + 1 - note.start) });
	return moved.filter((note, i) => moved.findIndex((other) => other.pitch === note.pitch && Math.abs(other.start - note.start) < EPS) === i).map(fits).sort((a, b) => a.start - b.start || b.pitch - a.pitch);
}
