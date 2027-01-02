// A take of an input (a microphone, a sound card) recorded into a cell of the Session: what the views, the host and the
// page that has the input say to each other about it, and the sums of its bars.
//
// The cell's scene is launched on the next bar line and the take begins with it, so the take starts where its clip
// starts. The input is open from the tap to the end of the take.
import { isFields, isText, listOf, type Check, isIndex, isNumber, isPositive, oneOf, optional, shape } from './messageCheck.ts';

/** The lengths to choose from, in bars. A take is never longer than the scene it is recorded into. */
export const TAKE_BARS = [1, 2, 4, 8, 16] as const;
export const DEFAULT_TAKE_BARS = 4;

/** An input to choose. The browser names them once the user has allowed one. */
export interface InputChoice {
	id: string;
	name: string;
}

/**
 * Where a take is: `asking` the browser for the input, the `count` before its first bar, `recording`, or `saving` its
 * file and its clip. `delay`: the delay of the input is measured.
 */
export type TakePhase = 'asking' | 'count' | 'recording' | 'saving' | 'delay';

/** What goes on in the page that has the input. */
export interface TakeProgress {
	phase: TakePhase;
	/** Bars of the take, as long as it will be. */
	bars: number;
	/** `count`: the beats left. `recording`: the bar it is in, from 1. */
	at?: number;
	/** The loudest sample heard just now, 1 is full scale. */
	level?: number;
	/** The input's name, once it is open. */
	input?: string;
}

/** To the page that has the input. */
export type ToTake =
	| { do: 'start'; section: number; bars: number; input?: string; /** Seconds to take off; without it what the browser reports. */ delay?: number }
	/** The take ends at the next bar line and is kept. */
	| { do: 'stop' }
	| { do: 'cancel' }
	/** Plays a short sound, hears it and says how late it came back. */
	| { do: 'delay'; input?: string };

/** From that page. */
export type FromTake =
	| { do: 'progress'; progress: TakeProgress }
	/** The input is closed. `problem`: why there is no take, for the user. */
	| { do: 'off'; problem?: string }
	| { do: 'inputs'; inputs: InputChoice[] }
	| { do: 'taken'; wav: Uint8Array; seconds: number; bars: number }
	| { do: 'delay'; seconds: number; input?: string };

/** From a view. `chain` is a column of the Session. */
export type TakeAsk = { do: 'record'; chain: number; section: number } | { do: 'stop' } | { do: 'cancel' } | { do: 'measure' } | { do: 'bars'; bars: number } | { do: 'input'; input?: string };

/** What the views show of it. */
export interface TakeView {
	bars: number;
	inputs: InputChoice[];
	/** The input chosen; none is the one the system uses. */
	input?: string;
	/** The delay taken off in milliseconds, once it was measured for this input. */
	delay?: number;
	/** The take that runs: its column and its scene. Both -1 while the delay is measured. */
	now?: TakeProgress & { chain: number; section: number };
}

/** The bars of a take into a scene of `scene` bars. */
export const takeBars = (wanted: number, scene: number): number => Math.max(1, Math.min(Math.round(wanted), Math.floor(scene)));

/**
 * The bars a take plays on from the page after its end, until the song plays its clip: that clip's next start after the
 * end of the take has passed when the file is written, so it is heard from the one after, or from the scene's next round.
 */
export const bridgeBars = (bars: number, scene: number): number => (bars >= scene ? bars : Math.min(bars, scene - bars));

/** The fields of upstream's Cyclist that say when a cycle is heard. */
export interface TakeClock {
	cps?: number;
	latency?: number;
	num_ticks_since_cps_change: number;
	num_cycles_at_cps_change: unknown;
	seconds_at_cps_change?: number;
}

/** When the notes of `cycle` are scheduled, on the clock of the audio context. Undefined until the scheduler has ticked since it was moved. */
export function timeOfCycle(clock: TakeClock, cycle: number): number | undefined {
	const { cps, latency = 0, seconds_at_cps_change: seconds } = clock;
	if (!cps || seconds === undefined || !clock.num_ticks_since_cps_change) return undefined;
	return (cycle - Number(clock.num_cycles_at_cps_change)) / cps + seconds + latency;
}

/** The words for a take that goes on. */
export function takeWords({ phase, bars, at = 0 }: TakeProgress): string {
	if (phase === 'asking') return 'Waiting for the microphone';
	if (phase === 'delay') return 'Listening for the test sound';
	if (phase === 'saving') return 'Saving the take';
	if (phase === 'count') return at > 0 ? `Starts in ${at}` : 'Starts at the next bar';
	return `Recording bar ${Math.min(bars, Math.max(1, at))} of ${bars}`;
}

const isBarCount: Check = (value) => Number.isSafeInteger(value) && (value as number) >= 1 && (value as number) <= 64;
const isProgress = shape({ phase: oneOf('asking', 'count', 'recording', 'saving', 'delay'), bars: isBarCount, at: optional(isNumber), level: optional(isNumber), input: optional(isText) });
const isInputs = listOf(shape({ id: isText, name: isText }));
/** A delay no sound card has is a slip of the measuring. */
const isDelay: Check = (value) => isNumber(value) && (value as number) >= 0 && (value as number) <= 1;
const isWav: Check = (value) => value instanceof Uint8Array;

const TO: Record<ToTake['do'], Check> = {
	start: shape({ section: isIndex, bars: isBarCount, input: optional(isText), delay: optional(isDelay) }),
	stop: () => true,
	cancel: () => true,
	delay: shape({ input: optional(isText) }),
};
const FROM: Record<FromTake['do'], Check> = {
	progress: shape({ progress: isProgress }),
	off: shape({ problem: optional(isText) }),
	inputs: shape({ inputs: isInputs }),
	taken: shape({ wav: isWav, seconds: isPositive, bars: isBarCount }),
	delay: shape({ seconds: isDelay, input: optional(isText) }),
};
const ASKS: Record<TakeAsk['do'], Check> = {
	record: shape({ chain: isIndex, section: isIndex }),
	stop: () => true,
	cancel: () => true,
	measure: () => true,
	bars: shape({ bars: isBarCount }),
	input: shape({ input: optional(isText) }),
};

const checked = (table: Record<string, Check>): Check => (value) => isFields(value) && isText(value.do) && Object.hasOwn(table, value.do) && !!table[value.do]?.(value);

export const isToTake = (value: unknown): value is ToTake => checked(TO)(value);
export const isFromTake = (value: unknown): value is FromTake => checked(FROM)(value);
export const isTakeAsk = (value: unknown): value is TakeAsk => checked(ASKS)(value);
