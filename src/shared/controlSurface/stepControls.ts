// What the encoders turn while a finger is on a step: how hard it is played and the chance
// that it plays, for a note of a melody its length too.
import type { RollNote } from '../pianoroll.ts';
import type { DeviceControl } from './deviceControls.ts';
import { isAt } from './noteSteps.ts';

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

/** `room`: the steps from this one to the end of the clip. Without a note yet: as the one that is being written. */
export function noteStepControls(card: string, note: RollNote | undefined, { rate, room }: { rate: number; room: number }, turned: Turned): DeviceControl[] {
	const length = turned.get('length') ?? Math.max(1, Math.round((note?.length ?? 1 / rate) * rate));
	return [
		{ card, param: 'length', label: 'Length', value: length, def: 1, range: { min: 1, max: Math.max(1, room), step: 1 }, text: `${length} step${length === 1 ? '' : 's'}` },
		share(card, 'velocity', 'Velocity', note?.velocity ?? 1, turned),
		share(card, 'chance', 'Chance', note?.chance ?? 1, turned),
	];
}

/** The notes of the clip with what was turned on those of the steps in hand. */
export function turnedNotes(notes: readonly RollNote[], steps: readonly { pitch: number; step: number }[], rate: number, turned: Turned): RollNote[] {
	const [length, velocity, chance] = ['length', 'velocity', 'chance'].map((param) => turned.get(param));
	return notes.map((note) =>
		steps.some(({ pitch, step }) => isAt(note, pitch, step, rate))
			? { ...note, ...(length === undefined ? {} : { length: length / rate }), ...(velocity === undefined ? {} : { velocity }), ...(chance === undefined ? {} : { chance }) }
			: note,
	);
}
