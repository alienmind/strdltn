// The messages between the extension host and the engine page (src/engine/), the page that plays a song outside a
// webview. Down, host to page, over Server-Sent Events: commands, each with an id the page answers. Up, page to host,
// with POST: answers, the page's state, and questions the host answers in the response. Everything that crosses is
// read here from `unknown`.
import { type EngineClock, readEngineClock } from './engineEvents.ts';
import { type FromPage, readFromPage, readToPage, type ToPage } from './engineRelay.ts';
import type { PackInfo } from './packs';
import type { SampleMap } from './protocol';

/** The workspace's sounds for the song that plays: its samples folder and the remote packs it names. */
export interface EngineSounds {
	samples: SampleMap;
	packs: PackInfo[];
}

export type EngineCommand =
	| { type: 'play'; id: number; code: string }
	| { type: 'stop'; id: number }
	| { type: 'state'; id: number }
	| { type: 'ping'; id: number }
	| { type: 'measure'; id: number; bars: number }
	| ({ type: 'sounds'; id: number } & EngineSounds)
	/** A message of the song's webview that the page handles too (src/shared/engineRelay.ts). */
	| { type: 'relay'; id: number; message: ToPage };

/** A command as the host writes it, before the channel gives it its id. */
export type EngineCommandBody = EngineCommand extends infer C ? (C extends { id: number } ? Omit<C, 'id'> : never) : never;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string');

function readSamples(value: unknown): SampleMap | undefined {
	if (!isRecord(value)) return undefined;
	return Object.values(value).every(isStrings) ? (value as SampleMap) : undefined;
}

function readPack(value: unknown): PackInfo | undefined {
	if (!isRecord(value) || typeof value.source !== 'string') return undefined;
	const cached = value.cached;
	if (cached === undefined) return { source: value.source };
	return isRecord(cached) && isRecord(cached.map) && typeof cached.base === 'string' ? { source: value.source, cached: { map: cached.map, base: cached.base } } : undefined;
}

function readPacks(value: unknown): PackInfo[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const packs = value.map(readPack);
	return packs.every((pack) => pack !== undefined) ? (packs as PackInfo[]) : undefined;
}

/** A command from the event stream, checked. Undefined for anything that is not one. */
export function readCommand(value: unknown): EngineCommand | undefined {
	if (!isRecord(value)) return undefined;
	const { type, id, code, bars } = value;
	if (typeof id !== 'number' || !Number.isInteger(id)) return undefined;
	switch (type) {
		case 'play':
			return typeof code === 'string' ? { type, id, code } : undefined;
		case 'stop':
		case 'state':
		case 'ping':
			return { type, id };
		case 'measure':
			return typeof bars === 'number' && Number.isInteger(bars) && bars > 0 ? { type, id, bars } : undefined;
		case 'relay': {
			const message = readToPage(value.message);
			return message && { type, id, message };
		}
		case 'sounds': {
			const samples = readSamples(value.samples);
			const packs = readPacks(value.packs);
			return samples && packs ? { type, id, samples, packs } : undefined;
		}
		default:
			return undefined;
	}
}

export interface EngineAudio {
	state: string;
	sampleRate: number;
	baseLatency: number | null;
	outputLatency: number | null;
	/** The `latencyHint` the page made its AudioContext with (`?latency=` of its address). */
	latencyHint?: string;
}

export interface EngineState {
	/** The default sounds are loaded (or their wait ran out): a play starts at once. */
	booted: boolean;
	started: boolean;
	/** The cycle the scheduler is at; 0 before the first play. */
	cycle: number;
	cps: number;
	/** The error of the last evaluation, if it failed. */
	error?: string;
	evaluations: number;
	/** The AudioContext did not start without a click: the page shows its overlay. */
	needsClick: boolean;
	visuals: boolean;
	/** The stage's frame rate now, and how often underruns of the sound made it lower it. */
	stage?: { fps: number; lowered: number };
	audio: EngineAudio;
	/** Files the page fetched that answered with an error status (samples, packs). */
	failedFiles: { url: string; status: number }[];
	/** Warnings and errors from upstream's logger and ours, the last ones. */
	warnings: string[];
	/** The last message of each kind of src/shared/engineRelay.ts and what it did in the page. */
	moves?: Record<string, unknown>;
	/** How often the page went in and out of sight since it loaded. */
	visibilityChanges?: number;
	/** `document.visibilityState` of the page now. */
	visibility?: string;
}

/** The answer to `play`: whether the evaluation went well, and whether the sound waits for a click in the page. */
export interface PlayResult {
	ok: boolean;
	error?: string;
	needsClick?: boolean;
}

/** Up from the page: the answer to a command, its state, or where its song is in time (`clock`, while it plays). */
export type PageReport = { type: 'answer'; id: number; result: unknown } | { type: 'state'; state: EngineState } | { type: 'clock'; clock: EngineClock } | { type: 'post'; message: FromPage };

/**
 * A report of the page, checked. The state is checked for the fields the host acts on (booted, started, cycle, the
 * audio's state); the rest is passed on as the page wrote it, for a reader of the log and the test.
 */
export function readReport(value: unknown): PageReport | undefined {
	if (!isRecord(value)) return undefined;
	if (value.type === 'answer') return typeof value.id === 'number' && Number.isInteger(value.id) ? { type: 'answer', id: value.id, result: value.result } : undefined;
	if (value.type === 'post') {
		const message = readFromPage(value.message);
		return message && { type: 'post', message };
	}
	if (value.type === 'clock') {
		const clock = readEngineClock(value.clock);
		return clock && { type: 'clock', clock };
	}
	if (value.type !== 'state' || !isRecord(value.state)) return undefined;
	const state = value.state;
	const ok = typeof state.booted === 'boolean' && typeof state.started === 'boolean' && typeof state.cycle === 'number' && isRecord(state.audio) && typeof state.audio.state === 'string';
	return ok ? { type: 'state', state: state as unknown as EngineState } : undefined;
}

/** `samples(map, 'https://...')` in a song: the host's cached copy of that folder, if it has every file. */
export type PageQuestion = { type: 'cacheFiles'; base: string; files: string[] };

export function readQuestion(value: unknown): PageQuestion | undefined {
	if (!isRecord(value) || value.type !== 'cacheFiles') return undefined;
	return typeof value.base === 'string' && isStrings(value.files) ? { type: 'cacheFiles', base: value.base, files: value.files } : undefined;
}

/** The answer to `play`, checked. Anything else counts as a failed play. */
export function readPlayResult(value: unknown): PlayResult {
	if (!isRecord(value) || typeof value.ok !== 'boolean') return { ok: false, error: 'the engine page gave no answer' };
	return { ok: value.ok, ...(typeof value.error === 'string' ? { error: value.error } : {}), ...(value.needsClick === true ? { needsClick: true } : {}) };
}

/** Adds `line` to `lines`, keeping the last `max`. */
export function keepLast(lines: string[], line: string, max: number): void {
	lines.push(line);
	if (lines.length > max) lines.splice(0, lines.length - max);
}
