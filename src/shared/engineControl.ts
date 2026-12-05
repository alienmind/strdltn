// The messages between the extension host and the engine page (src/engine/), the page that plays a song outside a
// webview. Down, host to page, over Server-Sent Events: commands, each with an id the page answers. Up, page to host,
// with POST: answers, the page's state, and questions the host answers in the response. Everything that crosses is
// read here from `unknown`.
import { type EngineClock, readEngineClock } from './engineEvents.ts';
import { type FromPage, readFromPage, readToPage, type ToPage } from './engineRelay.ts';
import type { PagePerf } from './diagnostics.ts';
import type { FirmwareCacheMap } from './firmware';
import type { PackInfo } from './packs';
import { type EvalTiming, readEvalTiming } from './quantize.ts';
import type { FirmwareInfo, SampleMap } from './protocol';
import { readStageCode, type StageCodeView } from './stageCode.ts';
import type { TakeKind, TakeResult } from './takeAssembly.ts';

/**
 * The workspace's sounds for the song that plays: its samples folder, the remote packs it names, the firmwares of its
 * firmware folder, and the cached copies of the firmwares it loads from an address.
 */
export interface EngineSounds {
	samples: SampleMap;
	packs: PackInfo[];
	firmware: FirmwareInfo[];
	firmwareCache: FirmwareCacheMap;
}

export type EngineCommand =
	/** `at: 'now'`: an edit from a view, heard at once; else it waits for the song's quantization. */
	| { type: 'play'; id: number; code: string; at?: EvalTiming }
	| { type: 'stop'; id: number }
	| { type: 'state'; id: number }
	| { type: 'ping'; id: number }
	| { type: 'measure'; id: number; bars: number }
	| ({ type: 'sounds'; id: number } & EngineSounds)
	/** A message of the song's webview that the page handles too (src/shared/engineRelay.ts). */
	| { type: 'relay'; id: number; message: ToPage }
	/** What "Code on stage" shows (src/shared/stageCode.ts). */
	| { type: 'code'; id: number; view: StageCodeView }
	/** Record of the song that plays: on starts take `take`, off ends it and sends it (src/shared/takeAssembly.ts). */
	| { type: 'record'; id: number; take: number; on: boolean }
	/** Render: `code` from its first cycle for `cycles`, speakers off, recorded as take `take`. */
	| { type: 'render'; id: number; take: number; code: string; cycles: number };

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

function readFirmwareList(value: unknown): FirmwareInfo[] | undefined {
	const ok = Array.isArray(value) && value.every((fw) => isRecord(fw) && typeof fw.id === 'string' && typeof fw.name === 'string' && typeof fw.url === 'string');
	return ok ? (value as FirmwareInfo[]) : undefined;
}

function readFirmwareCache(value: unknown): FirmwareCacheMap | undefined {
	return isRecord(value) && Object.values(value).every((url) => typeof url === 'string') ? (value as FirmwareCacheMap) : undefined;
}

function readPacks(value: unknown): PackInfo[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const packs = value.map(readPack);
	return packs.every((pack) => pack !== undefined) ? (packs as PackInfo[]) : undefined;
}

const isTake = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;

function readTakeCommand(value: Record<string, unknown>, id: number): EngineCommand | undefined {
	const { take, on, code, cycles } = value;
	if (!isTake(take)) return undefined;
	if (value.type === 'record') return typeof on === 'boolean' ? { type: 'record', id, take, on } : undefined;
	return typeof code === 'string' && typeof cycles === 'number' && cycles > 0 && Number.isFinite(cycles) ? { type: 'render', id, take, code, cycles } : undefined;
}

/** A command from the event stream, checked. Undefined for anything that is not one. */
export function readCommand(value: unknown): EngineCommand | undefined {
	if (!isRecord(value)) return undefined;
	const { type, id, code, bars, at } = value;
	if (typeof id !== 'number' || !Number.isInteger(id)) return undefined;
	switch (type) {
		case 'play':
			return typeof code === 'string' ? { type, id, code, ...(readEvalTiming(at) === 'now' ? { at: 'now' as const } : {}) } : undefined;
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
			const firmware = readFirmwareList(value.firmware);
			const firmwareCache = readFirmwareCache(value.firmwareCache);
			return samples && packs && firmware && firmwareCache ? { type, id, samples, packs, firmware, firmwareCache } : undefined;
		}
		case 'code': {
			const view = readStageCode(value.view);
			return view && { type, id, view };
		}
		case 'record':
		case 'render':
			return readTakeCommand(value, id);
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
	/** `playbackStats.underrunEvents` since the context was made, and the seconds it has run; Chromium only. */
	underruns?: number;
	playedS?: number;
}

/** The page's output as the performance check reads a webview's (src/shared/diagnostics.ts, `pagePerf`). */
export function enginePerf(audio: EngineAudio | undefined): PagePerf {
	if (!audio) return {};
	const ms = (seconds: number | null) => (seconds === null ? undefined : Math.round(seconds * 1000));
	return {
		...(ms(audio.baseLatency) === undefined ? {} : { baseLatencyMs: ms(audio.baseLatency) }),
		...(ms(audio.outputLatency) === undefined ? {} : { outputLatencyMs: ms(audio.outputLatency) }),
		...(audio.underruns === undefined ? {} : { underruns: audio.underruns, playedS: Math.round(audio.playedS ?? 0) }),
	};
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
	/** What "Code on stage" shows: its length and cursor, its look, the notes marked by the last evaluation, frames that lit some. */
	code?: { shown: boolean; length: number; head: number; theme?: string; fontSize: string; marks: number; lit: number; outlined: number };
}

/** The answer to `play`: whether the evaluation went well, and whether the sound waits for a click in the page. */
export interface PlayResult {
	ok: boolean;
	error?: string;
	needsClick?: boolean;
}

/**
 * Up from the page: the answer to a command, its state, where its song is in time (`clock`, while it plays), a message
 * for the views, or the end of a take. A take's file comes by its own route (src/shared/takeAssembly.ts); a take that
 * failed comes here.
 */
export type PageReport =
	| { type: 'answer'; id: number; result: unknown }
	| { type: 'state'; state: EngineState }
	| { type: 'clock'; clock: EngineClock }
	| { type: 'post'; message: FromPage }
	| { type: 'take'; take: number; result: TakeResult };

const TAKE_KINDS = new Set<unknown>(['record', 'render']);

/** A take that failed, as the page reports it. */
function readFailedTake(value: Record<string, unknown>): PageReport | undefined {
	const result = value.result;
	if (!isTake(value.take) || !isRecord(result) || result.ok !== false || !TAKE_KINDS.has(result.kind) || typeof result.error !== 'string') return undefined;
	return { type: 'take', take: value.take, result: { ok: false, kind: result.kind as TakeKind, error: result.error } };
}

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
	if (value.type === 'take') return readFailedTake(value);
	if (value.type !== 'state' || !isRecord(value.state)) return undefined;
	const state = value.state;
	const ok = typeof state.booted === 'boolean' && typeof state.started === 'boolean' && typeof state.cycle === 'number' && isRecord(state.audio) && typeof state.audio.state === 'string';
	return ok ? { type: 'state', state: state as unknown as EngineState } : undefined;
}

/**
 * A question of the page. `cacheFiles`: `samples(map, 'https://...')` in a song, the host's cached copy of that folder if
 * it has every file (`{ base }`). `emuWasm`: the address of fm1-emu's `fm1_web.wasm`, downloaded on demand (`{ url }`).
 * `firmwareStore`: the files a VIBE firmware stored in an earlier session (`{ files }`, bytes as src/shared/bytesJson.ts).
 */
export type PageQuestion = { type: 'cacheFiles'; base: string; files: string[] } | { type: 'emuWasm' } | { type: 'firmwareStore'; firmware: string };

export function readQuestion(value: unknown): PageQuestion | undefined {
	if (!isRecord(value)) return undefined;
	if (value.type === 'emuWasm') return { type: 'emuWasm' };
	if (value.type === 'firmwareStore') return typeof value.firmware === 'string' ? { type: 'firmwareStore', firmware: value.firmware } : undefined;
	if (value.type !== 'cacheFiles') return undefined;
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
