// What the parts of the song play, asked of its engine without playing it: the notes for a .mid file, for the
// tutorial's Verify, and for the check that a rewritten song plays the same notes (src/shared/reorganize.ts).
import { audible } from '../shared/arrangement';
import type { FromWebview, RenderHap } from '../shared/protocol';
import { noteCounts, noteDifference, type PlayedValue } from '../shared/sameNotes';
import { CHAIN_KEY } from './partTags';

interface Hap {
	whole: { begin: unknown; end: unknown };
	value: unknown;
	hasOnset?(): boolean;
}

/** A Strudel pattern, as far as it is read here. */
export interface QueryPattern {
	queryArc(begin: number, end: number, controls: { _cps: number }): Hap[];
}

/** The engine page's own state, read at every question. */
export interface PartHapsHost {
	/** The code in the editor; undefined before the editor is loaded. */
	code(): string | undefined;
	started(): boolean;
	cps(): number;
	/** Evaluates `code` without starting the scheduler. */
	evaluate(code: string): Promise<void>;
	/** The parts of the last good evaluation by engine label; a song without labels is one part, ''. */
	patterns(): [string, QueryPattern][];
}

type Answer<T extends FromWebview['type']> = Extract<FromWebview, { type: T }>;
type EvalError = { message: string; from?: number };
type PartNotes = { chain: string; haps: RenderHap[] }[];

/** The fields of a hap's value a .mid file reads (`hapToNote` in src/shared/midiRender.ts). */
const MIDI_FIELDS = new Set(['note', 'freq', 'n', 's', 'velocity', 'gain', 'midichan', 'clip', 'legato']);
/** At most this many haps of one part go to the host; more is a part no DAW wants as one track. */
const MAX_RENDER_HAPS = 20000;
const MAX_TUTORIAL_HAPS = 4000;
/** Bars asked of the parts before the page gets a turn to draw: a long song in one go holds the whole window for seconds. */
const STEP_BARS = 8;

const NOT_LOADED = 'the editor is not loaded yet';
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class PartHaps {
	private readonly host: PartHapsHost;
	private evaluations = 0;
	private failed: EvalError | undefined;
	/** One question at a time evaluates: two at once would read each other's parts. */
	private queue: Promise<unknown> = Promise.resolve();

	constructor(host: PartHapsHost) {
		this.host = host;
	}

	/** An evaluation of the song went well. */
	evaluated(): void {
		this.evaluations++;
	}

	evalFailed(error: EvalError): void {
		this.failed = error;
	}

	/**
	 * Render to .mid: every hap with an onset and a sound that the parts play in [0, cycles), with the fields of its value
	 * a MIDI file needs. A stopped song is evaluated first, without playing, so the file is the code as it is now; a
	 * playing song gives its patterns of the last good evaluation, which is what is heard.
	 */
	midi(id: number, chains: string[] | undefined, cycles: number): Promise<Answer<'midiHaps'>> {
		return this.inTurn(async () => {
			try {
				if (!this.host.started() && (await this.evaluate(this.code()))) throw new Error('the song does not evaluate: see the error in the editor');
				const parts = await this.notes(cycles, MAX_RENDER_HAPS, (key) => MIDI_FIELDS.has(key), chains);
				return { type: 'midiHaps', id, cps: this.host.cps(), parts };
			} catch (error) {
				return { type: 'midiHaps', id, cps: this.host.cps(), error: messageOf(error) };
			}
		});
	}

	/**
	 * The tutorial's Verify: the code as it is now is evaluated (a stopped song stays stopped, a playing one takes the new
	 * code as Ctrl+Enter would), then every hap with an onset of every part in [0, cycles) goes to the host with all the
	 * plain fields of its value, so the checks see effects and banks (src/shared/tutorial.ts).
	 */
	tutorial(id: number, cycles: number): Promise<Answer<'tutorialHaps'>> {
		return this.inTurn(async () => {
			try {
				const failed = await this.evaluate(this.code());
				if (failed) return { type: 'tutorialHaps', id, cps: this.host.cps(), error: failed.message, ...(failed.from === undefined ? {} : { errorFrom: failed.from }) };
				return { type: 'tutorialHaps', id, cps: this.host.cps(), parts: await this.notes(cycles, MAX_TUTORIAL_HAPS, (key) => key !== CHAIN_KEY) };
			} catch (error) {
				return { type: 'tutorialHaps', id, cps: this.host.cps(), error: messageOf(error) };
			}
		});
	}

	/**
	 * Whether `code` plays the notes the song plays now, over [0, cycles). Only while the song is stopped: `code` takes
	 * the place of the song in the engine for a moment, and the song is evaluated again at the end, also after an error.
	 */
	compare(id: number, code: string, cycles: number): Promise<Answer<'songCompared'>> {
		return this.inTurn(async () => {
			let answer: Answer<'songCompared'>;
			try {
				if (this.host.started()) throw new Error('the song is playing');
				const before = await this.allNotes(this.code(), cycles);
				const after = await this.allNotes(code, cycles);
				let notes = 0;
				for (const count of before.values()) notes += count;
				answer = { type: 'songCompared', id, notes, different: noteDifference(before, after) };
			} catch (error) {
				answer = { type: 'songCompared', id, error: messageOf(error) };
			}
			const now = this.host.code();
			if (now !== undefined && !this.host.started()) await this.evaluate(now);
			return answer;
		});
	}

	private inTurn<T>(work: () => Promise<T>): Promise<T> {
		const next = this.queue.then(work);
		// The questions answer their own errors; one that threw anyway does not block the next.
		this.queue = next.catch(() => undefined);
		return next;
	}

	private code(): string {
		const code = this.host.code();
		if (code === undefined) throw new Error(NOT_LOADED);
		return code;
	}

	/** Evaluates `code`; its error when it does not evaluate. The engine reports both by callback, not by a throw. */
	private async evaluate(code: string): Promise<EvalError | undefined> {
		const before = this.evaluations;
		this.failed = undefined;
		await this.host.evaluate(code);
		return this.evaluations === before ? (this.failed ?? { message: 'the code does not evaluate' }) : undefined;
	}

	private *sounding(pattern: QueryPattern, from: number, to: number): Generator<Hap> {
		for (const hap of pattern.queryArc(from, to, { _cps: this.host.cps() })) if (hap?.hasOnset?.() && audible(hap.value)) yield hap;
	}

	private async notes(cycles: number, max: number, wanted: (key: string) => boolean, chains?: string[]): Promise<PartNotes> {
		const asked = this.host.patterns().filter(([chain]) => !chains || chains.includes(chain));
		const parts = asked.map(([chain, pattern]) => ({ chain, pattern, haps: [] as RenderHap[] }));
		for (let from = 0; from < cycles; from += STEP_BARS) {
			for (const { pattern, haps } of parts) {
				for (const hap of this.sounding(pattern, from, Math.min(cycles, from + STEP_BARS))) {
					const value = plainValue(hap.value, wanted);
					if (value !== undefined && haps.length < max) haps.push({ begin: Number(hap.whole.begin), end: Number(hap.whole.end), value });
				}
			}
			await pause();
		}
		return parts.map(({ chain, haps }) => ({ chain, haps }));
	}

	/** Every note of the whole song under `code`, whichever part plays it. */
	private async allNotes(code: string, cycles: number): Promise<Map<string, number>> {
		const failed = await this.evaluate(code);
		if (failed) throw new Error(failed.message);
		const counts = new Map<string, number>();
		const patterns = this.host.patterns();
		for (let from = 0; from < cycles; from += STEP_BARS) {
			for (const [, pattern] of patterns) {
				const played: PlayedValue[] = [];
				for (const hap of this.sounding(pattern, from, Math.min(cycles, from + STEP_BARS))) played.push({ begin: Number(hap.whole.begin), end: Number(hap.whole.end), value: hap.value });
				noteCounts(played, counts);
			}
			await pause();
		}
		return counts;
	}
}

/** The page's turn to draw and to answer. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The numbers and texts of a hap's value under the wanted keys; undefined for a value that is neither. */
function plainValue(value: unknown, wanted: (key: string) => boolean): RenderHap['value'] | undefined {
	if (typeof value === 'number' || typeof value === 'string') return value;
	if (!value || typeof value !== 'object') return undefined;
	return Object.fromEntries(Object.entries(value).filter(([key, v]) => wanted(key) && (typeof v === 'number' || typeof v === 'string')));
}
