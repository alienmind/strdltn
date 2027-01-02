// What the encoders turn while a finger is on a step: how hard it is played and the chance
// that it plays, for a note of a melody its length and how far beside the step it starts too.
import type { RollNote } from '../pianoroll.ts';
import type { DeviceControl } from './deviceControls.ts';
import { EARLY, isAt } from './noteSteps.ts';

const SHARE = { min: 0.05, max: 1, step: 0.05 };
const percent = (value: number) => `${Math.round(value * 100)}%`;

/** What the hand turned, by the name of the control: it counts more than the code, which follows it. */
export type Turned = ReadonlyMap<string, number>;

function share(card: string, param: string, label: string, value: number, turned: Turned): DeviceControl {
	const now = turned.get(param) ?? value;
	return { card, param, label, value: now, def: 1, range: SHARE, text: percent(now) };
}

export const drumStepControls = (card: string, { hit, velocity = 1 }: { hit?: number | undefined; velocity?: number | undefined }, turned: Turned): DeviceControl[] => [
	share(card, 'velocity', 'Velocity', velocity, turned),
	share(card, 'chance', 'Chance', hit || 1, turned),
];

/** How far beside its step a note starts, in steps. In quarters, so its bar is written in few words; not before its bar. */
function nudge(card: string, note: RollNote | undefined, { rate, step }: { rate: number; step: number }, turned: Turned): DeviceControl {
	const value = turned.get('nudge') ?? (note ? Math.round((note.start * rate - step) * 100) / 100 : 0);
	return { card, param: 'nudge', label: 'Nudge', value, def: 0, range: { min: step % rate ? -EARLY : 0, max: 0.5, step: 0.25 }, text: `${value > 0 ? '+' : ''}${percent(value)}` };
}

/** `room`: the steps from this one to the end of the clip. Without a note yet: as the one that is being written. */
export function noteStepControls(card: string, note: RollNote | undefined, { rate, step, room }: { rate: number; step: number; room: number }, turned: Turned): DeviceControl[] {
	const length = turned.get('length') ?? Math.max(1, Math.round((note?.length ?? 1 / rate) * rate));
	return [
		{ card, param: 'length', label: 'Length', value: length, def: 1, range: { min: 1, max: Math.max(1, room), step: 1 }, text: `${length} step${length === 1 ? '' : 's'}` },
		share(card, 'velocity', 'Velocity', note?.velocity ?? 1, turned),
		share(card, 'chance', 'Chance', note?.chance ?? 1, turned),
		nudge(card, note, { rate, step }, turned),
	];
}

/** The notes of the clip with what was turned on those of the steps in hand. */
export function turnedNotes(notes: readonly RollNote[], steps: readonly { pitch: number; step: number }[], rate: number, turned: Turned): RollNote[] {
	const [length, velocity, chance, beside] = ['length', 'velocity', 'chance', 'nudge'].map((param) => turned.get(param));
	return notes.map((note) => {
		const held = steps.find(({ pitch, step }) => isAt(note, pitch, step, rate));
		if (!held) return note;
		const start = beside === undefined ? note.start : (held.step + (held.step % rate ? beside : Math.max(0, beside))) / rate;
		return { ...note, start, ...(length === undefined ? {} : { length: length / rate }), ...(velocity === undefined ? {} : { velocity }), ...(chance === undefined ? {} : { chance }) };
	});
}

/** The note of a step silent, or heard again at full velocity. */
export const mutedNotes = (notes: readonly RollNote[], { pitch, step }: { pitch: number; step: number }, rate: number): RollNote[] =>
	notes.map((note) => (isAt(note, pitch, step, rate) ? { ...note, velocity: note.velocity ? 0 : 1 } : note));
