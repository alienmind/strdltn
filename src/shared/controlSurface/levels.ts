// The faders or encoders of a control surface on the gains of the parts in its ring. A fader stays where a hand left it,
// so it takes a level over only once it reaches it (pickup, as the knobs of src/shared/knob.ts); an encoder has no
// position and turns the level from where it is.
import { type Pickup, pickup, snap } from '../knob.ts';

/** The level of a part, as its code has it. */
export type Level =
	/** A `slider(...)` in its `.gain(...)`: the fader of the Faders view. */
	| { kind: 'slider'; value: number; min: number; max: number; step?: number }
	/** No slider yet: a plain number, or none (full level). The first move that takes it over gives the part a slider. */
	| { kind: 'fixed'; value: number }
	/** Nothing a fader can move: a pattern, or a member of a stack without a slider. */
	| { kind: 'none'; reason: string };

/** What a move of a control gives: the value to write, or where the control waits for the level. */
export type LevelMove = { write: number } | { waiting: number; for: number } | undefined;

interface Range {
	min: number;
	max: number;
	step?: number;
}

/** The range of a level: that of its slider, or of the one it would get. */
export function rangeOf(level: Exclude<Level, { kind: 'none' }>): Range {
	return level.kind === 'slider' ? level : { min: 0, max: Math.max(1, level.value) };
}

export class LevelControls {
	/** Per control: the level it acts on (`key`), its last position, its pickup, and where an encoder really is. */
	private readonly states = new Map<number, { key: string; position?: number; pickup: Pickup; exact?: number }>();

	/** The state of control `index` on level `key`. On another level the pickup starts over, from where the fader is. */
	private stateOf(index: number, key: string, range: Range) {
		const old = this.states.get(index);
		if (old?.key === key) return old;
		const at = old?.position;
		const state: { key: string; position?: number; pickup: Pickup; exact?: number } = {
			key,
			...(at === undefined ? {} : { position: at }),
			pickup: { engaged: false, ...(at === undefined ? {} : { knob: range.min + at * (range.max - range.min) }) },
		};
		this.states.set(index, state);
		return state;
	}

	/** Fader `index` came to `position` (0 to 1) while it stands for level `key`. */
	fader(index: number, position: number, key: string, level: Level): LevelMove {
		const range = level.kind === 'none' ? { min: 0, max: 1 } : rangeOf(level);
		const state = this.stateOf(index, key, range);
		state.position = position;
		if (level.kind === 'none') return undefined;
		const step = pickup(state.pickup, range, level.value, position);
		state.pickup = step.state;
		if (step.write !== undefined) return { write: step.write };
		return { waiting: range.min + position * (range.max - range.min), for: level.value };
	}

	/** Encoder `index` turned by `turn` of a whole turn, which is the whole range of the level. */
	encoder(index: number, turn: number, key: string, level: Level): LevelMove {
		if (level.kind === 'none') return undefined;
		const range = rangeOf(level);
		const state = this.stateOf(index, key, range);
		// Small turns add up here: each alone can be less than a step of the slider.
		const from = state.exact !== undefined && snap(state.exact, range) === level.value ? state.exact : level.value;
		const exact = Math.min(range.max, Math.max(range.min, from + turn * (range.max - range.min)));
		state.exact = exact;
		const write = snap(exact, range);
		return write === level.value ? undefined : { write };
	}
}
