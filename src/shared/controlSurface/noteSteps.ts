// The notes of a melody clip at one pitch as steps, for a surface that shows them over its keys: a press puts a note of one
// step there or takes out the ones that start in it.
import type { RollNote } from '../pianoroll.ts';

/** Steps of a cycle: sixteenths, as a drum part starts with. */
export const NOTE_STEPS = 16;
const EPS = 1e-6;

/** The step of `rate` a cycle a note starts in. */
const stepOf = ({ start }: RollNote, rate: number) => Math.floor(start * rate + EPS);

/** 1 for each step a note of `pitch` starts in. */
export function noteSteps(notes: readonly RollNote[], pitch: number, cycles: number, rate: number = NOTE_STEPS): number[] {
	const starts = new Set(notes.filter((note) => note.pitch === pitch).map((note) => stepOf(note, rate)));
	return Array.from({ length: cycles * rate }, (_, step) => (starts.has(step) ? 1 : 0));
}

export const isAt = (note: RollNote, pitch: number, step: number, rate: number): boolean => note.pitch === pitch && stepOf(note, rate) === step;

export function toggleNote(notes: readonly RollNote[], pitch: number, step: number, rate: number = NOTE_STEPS, velocity = 1): RollNote[] {
	const left = notes.filter((note) => !isAt(note, pitch, step, rate));
	if (left.length < notes.length) return left;
	return [...left, { start: step / rate, length: 1 / rate, pitch, velocity, chance: 1 }].sort((a, b) => a.start - b.start || b.pitch - a.pitch);
}
