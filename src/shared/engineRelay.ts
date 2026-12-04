// The song's messages that cross between the extension host and the engine page (src/engine/) besides play and stop:
// what changes a playing song without an evaluation (a seek, a launch, a slider, the limiter, a preview, MIDI in), down
// to the page, and what the page answers for the views (a jump, the clip launches, MIDI out), up to the host. They have
// the shapes the song's webview uses (src/shared/protocol.ts), so the page runs the webview's own handlers on them and
// the host routes what comes up as if the song's webview had sent it. Read here from `unknown`, field by field.
import type { ClipLaunch, ClipLaunchView } from './clipLaunch';
import type { MidiOut, MidiPorts } from './midi';
import type { FromWebview, ToWebview } from './protocol';

/** Down, host to page. `slider` is the live value of a slider by its id (`slider_<offset>` of the evaluated code). */
export type ToPage =
	| Extract<ToWebview, { type: 'seek' | 'launch' | 'launchClip' | 'limiter' | 'preview' | 'midiIn' | 'midiPong' | 'midiPorts' | 'midiMonitor' }>
	| { type: 'slider'; id: string; value: number };

/** Up, page to host. */
export type FromPage = Extract<FromWebview, { type: 'jump' | 'clipLaunches' | 'midiOut' | 'midiPing' | 'midiListen' | 'midiPanic' | 'log' }>;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const num = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const str = (value: unknown): value is string => typeof value === 'string';
const optional = <T>(value: unknown, check: (v: unknown) => v is T): boolean => value === undefined || check(value);
const bytes = (value: unknown): value is number[] => Array.isArray(value) && value.every((b) => Number.isInteger(b) && b >= 0 && b <= 255);
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(str);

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
	return { type: 'launchClip', ...launch };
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

/** A message for the page, checked; undefined for anything else. */
export function readToPage(value: unknown): ToPage | undefined {
	if (!isRecord(value)) return undefined;
	switch (value.type) {
		case 'seek':
			return num(value.cycle) ? { type: 'seek', cycle: value.cycle } : undefined;
		case 'launch':
			return Number.isInteger(value.section) ? { type: 'launch', section: value.section as number } : undefined;
		case 'launchClip':
			return readLaunchClip(value);
		case 'limiter':
			return typeof value.on === 'boolean' ? { type: 'limiter', on: value.on } : undefined;
		case 'preview':
			return str(value.name) && Number.isInteger(value.index) ? { type: 'preview', name: value.name, index: value.index as number } : undefined;
		case 'slider':
			return str(value.id) && num(value.value) ? { type: 'slider', id: value.id, value: value.value } : undefined;
		default:
			return readMidiToPage(value);
	}
}

function readView(value: unknown): value is ClipLaunchView {
	return isRecord(value) && str(value.chain) && num(value.at) && optional(value.section, num) && optional(value.clip, str);
}

function readMidiOut(value: unknown): value is MidiOut {
	return isRecord(value) && bytes(value.bytes) && num(value.at) && (value.port === undefined || str(value.port) || num(value.port));
}

const JUMP_STATES = new Set(['queued', 'landed', 'dropped']);
const LOG_LEVELS = new Set(['info', 'warn', 'error']);

/** A message of the page for the host, checked; undefined for anything else. */
export function readFromPage(value: unknown): FromPage | undefined {
	if (!isRecord(value)) return undefined;
	switch (value.type) {
		case 'jump': {
			const { state, section, at, to } = value;
			return str(state) && JUMP_STATES.has(state) && num(section) && num(at) && num(to) ? { type: 'jump', state: state as 'queued' | 'landed' | 'dropped', section, at, to } : undefined;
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
			return undefined;
	}
}

/**
 * The part of a message to the song's webview that the engine page takes too, while it plays that song. A clip launch
 * with `at` is the page's own bar coming back to the webview: not sent again. Sliders go by their own way (`sliderLive`
 * with its id), MIDI by the page's own client of the MIDI bridge.
 */
export function pageMessageFor(message: ToWebview): ToPage | undefined {
	switch (message.type) {
		case 'seek':
		case 'launch':
		case 'limiter':
		case 'preview':
		case 'midiMonitor':
			return readToPage(message);
		case 'launchClip':
			return message.at === undefined ? readToPage(message) : undefined;
		default:
			return undefined;
	}
}
