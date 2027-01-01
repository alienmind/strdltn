// The notes of a melody clip at one pitch as steps, for a surface that shows them over its keys: a press puts a note of one
// step there or takes out the ones that start in it.
import type { RollNote } from '../pianoroll.ts';

/** Steps of a cycle: sixteenths, as a drum part starts with. */
export const NOTE_STEPS = 16;
const EPS = 1e-6;

const stepOf = ({ start }: RollNote) => Math.floor(start * NOTE_STEPS + EPS);

/** 1 for each step a note of `pitch` starts in. */
export function noteSteps(notes: readonly RollNote[], pitch: number, cycles: number): number[] {
	const starts = new Set(notes.filter((note) => note.pitch === pitch).map(stepOf));
	return Array.from({ length: cycles * NOTE_STEPS }, (_, step) => (starts.has(step) ? 1 : 0));
}

export function toggleNote(notes: readonly RollNote[], pitch: number, step: number): RollNote[] {
	const left = notes.filter((note) => note.pitch !== pitch || stepOf(note) !== step);
	if (left.length < notes.length) return left;
	return [...left, { start: step / NOTE_STEPS, length: 1 / NOTE_STEPS, pitch, velocity: 1, chance: 1 }].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
}
