// The song's messages that cross between the extension host and the engine page (src/engine/) besides play and stop:
// what changes a playing song without an evaluation (a seek, a launch, a slider, the limiter, a preview, MIDI in, a
// firmware's knob) and which streams a view reads (meters, spectrum), down to the page, and what the page answers for
// the views (a jump, the clip launches, MIDI out, the firmwares that run, the meters and the spectrum), up to the host.
// They have
// the shapes the song's webview uses (src/shared/protocol.ts), so the page runs the webview's own handlers on them and
// the host routes what comes up as if the song's webview had sent it. Read here from `unknown`, field by field.
import { readBytes } from './bytesJson.ts';
import { previewLevel } from './preview.ts';
import type { ClipLaunch, ClipLaunchView } from './clipLaunch';
import type { DeviceInfo, DeviceRequest } from './devices';
import type { MidiOut, MidiPorts } from './midi';
import type { FromWebview, ScopeFrame, ToWebview } from './protocol';
import { type FromPlugins, readFromPlugins, readToPlugins, type ToPlugins } from './plugins.ts';
import { type FromTake, isFromTake, isToTake } from './audioTake.ts';
import { isPadLoad } from './padLoading.ts';
import { isPartHit } from './rack/hits.ts';
import { readTakePart, type TakePart } from './takeParts.ts';

/** Down, host to page. `slider` is the live value of a slider by its id (`slider_<offset>` of the evaluated code). */
export type ToPage =
	| Extract<ToWebview, { type: 'seek' | 'launch' | 'launchClip' | 'release' | 'loop' | 'limiter' | 'preview' | 'tap' | 'loadPads' | 'take' | 'midiIn' | 'midiPong' | 'midiPorts' | 'midiMonitor' | 'device' | 'meters' | 'spectrum' }>
	| { type: 'slider'; id: string; value: number }
	| ToPlugins;

/**
 * Up, page to host. `frame` comes by its own binary POST (src/desktop/engineServer.ts), not through `readFromPage`.
 * `showCode` is the key on the stage that hides or shows the code (`strdltn.stage.showCode`).
 */
export type FromPage =
	| Extract<FromWebview, { type: 'jump' | 'clipLaunches' | 'midiOut' | 'midiPing' | 'midiListen' | 'midiPanic' | 'log' | 'devices' | 'scopes' | 'spectrum' | 'hits' | 'padLoad' | 'firmwareStore' | 'frame' }>
	| { type: 'showCode'; on: boolean }
	| { type: 'take'; take: FromTake }
	/** The file of a take (src/shared/takeParts.ts): `take` has all but that. */
	| { type: 'takePart'; part: TakePart }
	| FromPlugins;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const num = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const str = (value: unknown): value is string => typeof value === 'string';
const optional = <T>(value: unknown, check: (v: unknown) => v is T): boolean => value === undefined || check(value);
const bytes = (value: unknown): value is number[] => Array.isArray(value) && value.every((b) => Number.isInteger(b) && b >= 0 && b <= 255);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(str);
const numbers = (value: unknown): value is number[] => Array.isArray(value) && value.every(num);

function readSpan(value: unknown): value is { start: number; length: number } {
	return isRecord(value) && num(value.start) && num(value.length);
}

function readLaunchClip(m: Record<string, unknown>): ToPage | undefined {
	const ok = str(m.chain) && optional(m.section, num) && optional(m.clip, str) && optional(m.solo, str) && optional(m.span, readSpan);
	if (!ok) return undefined;
	const launch: ClipLaunch = { chain: m.chain as string };
	if (m.section !== undefined) launch.section = m.section as number;
	if (m.clip !== undefined) launch.clip = m.clip as string;
	if (m.solo !== undefined) launch.solo = m.solo as string;
	if (m.span !== undefined) launch.span = m.span as ClipLaunch['span'];
	return { type: 'launchClip', ...launch, ...(m.refresh === true ? { refresh: true } : {}) };
}

function readMidiToPage(m: Record<string, unknown>): ToPage | undefined {
	switch (m.type) {
		case 'midiIn':
			return str(m.port) && bytes(m.bytes) && optional(m.at, num) ? { type: 'midiIn', port: m.port, bytes: m.bytes, ...(num(m.at) ? { at: m.at } : {}) } : undefined;
		case 'midiPong':
			return num(m.id) && num(m.sent) && num(m.now) ? { type: 'midiPong', id: m.id, sent: m.sent, now: m.now } : undefined;
		case 'midiPorts': {
			const ports = m.ports;
			if (!isRecord(ports) || !strings(ports.outputs) || !strings(ports.inputs)) return undefined;
			const read: MidiPorts = { outputs: ports.outputs, inputs: ports.inputs, ...(ports.missing === true ? { missing: true } : {}) };
			return { type: 'midiPorts', ports: read };
		}
		case 'midiMonitor':
			return optional(m.chain, num) && optional(m.port, str) ? { type: 'midiMonitor', ...(num(m.chain) ? { chain: m.chain } : {}), ...(str(m.port) ? { port: m.port } : {}) } : undefined;
		default:
			return undefined;
	}
}

function readDeviceRequest(value: unknown): DeviceRequest | undefined {
	if (!isRecord(value) || !str(value.key)) return undefined;
	const { action, key } = value;
	switch (action) {
		case 'draw':
			return typeof value.on === 'boolean' ? { action, key, on: value.on } : undefined;
		case 'painted':
			return { action, key };
		case 'param':
			return num(value.index) && num(value.value) ? { action, key, index: value.index, value: value.value } : undefined;
		case 'control': {
			const { event, id, down, value: amount } = value;
			return (event === 3 || event === 4) && num(id) && num(down) && num(amount) ? { action, key, event, id, down, value: amount } : undefined;
		}
		default:
			return undefined;
	}
}

/** A message for the page, checked; undefined for anything else. */
export function readToPage(value: unknown): ToPage | undefined {
	if (!isRecord(value)) return undefined;
	switch (value.type) {
		case 'seek':
			return num(value.cycle) ? { type: 'seek', cycle: value.cycle } : undefined;
		case 'launch':
			return Number.isInteger(value.section) ? { type: 'launch', section: value.section as number, ...(value.now === true ? { now: true } : {}) } : undefined;
		case 'release':
			return { type: 'release' };
		case 'loop': {
			const { range } = value;
			return isRecord(range) && num(range.start) && num(range.bars) && range.bars > 0 ? { type: 'loop', range: { start: range.start, bars: range.bars } } : { type: 'loop' };
		}
		case 'launchClip':
			return readLaunchClip(value);
		case 'limiter':
			return typeof value.on === 'boolean' ? { type: 'limiter', on: value.on } : undefined;
		case 'preview':
			return str(value.name) && Number.isInteger(value.index) ? { type: 'preview', name: value.name, index: value.index as number, level: previewLevel(value.level) } : undefined;
		case 'tap':
			return str(value.part) && str(value.sound) && (value.bank === undefined || str(value.bank)) && optional(value.note, num) && optional(value.velocity, num) ? { type: 'tap', part: value.part, sound: value.sound, ...(value.bank ? { bank: value.bank } : {}), ...(num(value.note) ? { note: value.note } : {}), ...(num(value.velocity) ? { velocity: value.velocity } : {}) } : undefined;
		case 'loadPads':
			return str(value.part) && strings(value.sounds) && optional(value.bank, str) && optional(value.notes, numbers) ? { type: 'loadPads', part: value.part, sounds: value.sounds, ...(value.bank ? { bank: value.bank as string } : {}), ...(numbers(value.notes) ? { notes: value.notes } : {}) } : undefined;
		case 'take':
			return isToTake(value.ask) ? { type: 'take', ask: value.ask } : undefined;
		case 'slider':
			return str(value.id) && num(value.value) ? { type: 'slider', id: value.id, value: value.value } : undefined;
		case 'device': {
			const request = readDeviceRequest(value.request);
			return request && { type: 'device', request };
		}
		case 'meters':
			if (typeof value.on !== 'boolean' || (value.parts !== undefined && !strings(value.parts))) return undefined;
			return { type: 'meters', on: value.on, ...(value.parts ? { parts: value.parts } : {}) };
		case 'spectrum':
			return value.chains === undefined || strings(value.chains) ? { type: 'spectrum', ...(value.chains ? { chains: value.chains } : {}) } : undefined;
		default:
			return readMidiToPage(value) ?? readToPlugins(value);
	}
}

function readView(value: unknown): value is ClipLaunchView {
	return isRecord(value) && str(value.chain) && num(value.at) && optional(value.section, num) && optional(value.clip, str);
}

function readMidiOut(value: unknown): value is MidiOut {
	return isRecord(value) && bytes(value.bytes) && num(value.at) && (value.port === undefined || str(value.port) || num(value.port));
}

function readDevice(value: unknown): value is DeviceInfo {
	return isRecord(value) && str(value.key) && str(value.id) && num(value.orbit) && Array.isArray(value.params) && value.params.every(isRecord) && optional(value.midiIn, num);
}

function readScope(value: unknown): value is ScopeFrame {
	const peak = isRecord(value) ? value.peak : undefined;
	const side = (v: unknown) => v === null || num(v);
	return isRecord(value) && str(value.chain) && num(value.level) && (peak === undefined || (Array.isArray(peak) && peak.length === 2 && peak.every(side)));
}

/** The firmwares, meters and spectrum of the page, and its stored files: what the webview's audio sends. */
function readAudioFromPage(value: Record<string, unknown>): FromPage | undefined {
	switch (value.type) {
		case 'devices':
			return Array.isArray(value.devices) && value.devices.every(readDevice) ? { type: 'devices', devices: value.devices } : undefined;
		case 'scopes':
			return Array.isArray(value.scopes) && value.scopes.every(readScope) ? { type: 'scopes', scopes: value.scopes } : undefined;
		case 'spectrum':
			return str(value.chain) && numbers(value.bins) && optional(value.wave, numbers) ? { type: 'spectrum', chain: value.chain, bins: value.bins, ...(numbers(value.wave) ? { wave: value.wave } : {}) } : undefined;
		case 'hits':
			return str(value.chain) && Array.isArray(value.hits) && value.hits.every(isPartHit) ? { type: 'hits', chain: value.chain, hits: value.hits } : undefined;
		case 'padLoad':
			return isPadLoad(value.load) ? { type: 'padLoad', load: value.load } : undefined;
		case 'firmwareStore': {
			const data = value.data === null ? null : readBytes(value.data);
			return str(value.firmware) && str(value.name) && data !== undefined ? { type: 'firmwareStore', firmware: value.firmware, name: value.name, data } : undefined;
		}
		case 'take':
			return isFromTake(value.take) ? { type: 'take', take: value.take } : undefined;
		case 'takePart': {
			const part = readTakePart(value.part);
			return part && { type: 'takePart', part };
		}
		case 'showCode':
			return typeof value.on === 'boolean' ? { type: 'showCode', on: value.on } : undefined;
		default:
			return readFromPlugins(value);
	}
}

const JUMP_STATES = new Set(['queued', 'landed', 'dropped', 'released']);
const LOG_LEVELS = new Set(['info', 'warn', 'error']);

/** A message of the page for the host, checked; undefined for anything else. */
export function readFromPage(value: unknown): FromPage | undefined {
	if (!isRecord(value)) return undefined;
	switch (value.type) {
		case 'jump': {
			const { state, section, at, to } = value;
			return str(state) && JUMP_STATES.has(state) && num(section) && num(at) && num(to) ? { type: 'jump', state: state as 'queued' | 'landed' | 'dropped' | 'released', section, at, to } : undefined;
		}
		case 'clipLaunches':
			return Array.isArray(value.launches) && value.launches.every(readView) ? { type: 'clipLaunches', launches: value.launches as ClipLaunchView[] } : undefined;
		case 'midiOut':
			return Array.isArray(value.events) && value.events.every(readMidiOut) ? { type: 'midiOut', events: value.events as MidiOut[] } : undefined;
		case 'midiPing':
			return num(value.id) && num(value.sent) ? { type: 'midiPing', id: value.id, sent: value.sent } : undefined;
		case 'midiListen':
			return str(value.port) ? { type: 'midiListen', port: value.port } : undefined;
		case 'midiPanic':
			return { type: 'midiPanic' };
		case 'log':
			return str(value.level) && LOG_LEVELS.has(value.level) && str(value.message) ? { type: 'log', level: value.level as 'info' | 'warn' | 'error', message: value.message } : undefined;
		default:
			return readAudioFromPage(value);
	}
}

/**
 * The part of a message to the song's webview that the engine page takes too, while it plays that song. A clip launch
 * with `at` is the page's own bar coming back to the webview: not sent again. Sliders go by their own way (`sliderLive`
 * with its id), MIDI by the page's own client of the MIDI bridge. `meters` and `spectrum` say which streams a view
 * reads; a silent webview reads none.
 */
export function pageMessageFor(message: ToWebview): ToPage | undefined {
	switch (message.type) {
		case 'seek':
		case 'launch':
		case 'release':
		case 'loop':
		case 'limiter':
		case 'preview':
		case 'tap':
		case 'loadPads':
		case 'take':
		case 'midiMonitor':
		case 'device':
		case 'meters':
		case 'spectrum':
			return readToPage(message);
		case 'pluginPage':
			return message;
		case 'plugins':
			// The page has the plugins' files from its own server, by the same names (src/extension/enginePage.ts).
			return { ...message, chain: message.chain.map((load) => ({ ...load, url: `extra/${load.url.split('/').pop() ?? ''}` })) };
		case 'launchClip':
			return message.at === undefined ? readToPage(message) : undefined;
		default:
			return undefined;
	}
}
