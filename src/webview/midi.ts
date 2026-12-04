// MIDI for songs, under upstream's names: `.midi()`, `midin()`, `midikeys()`, `midimaps()`
// and `defaultmidimap()`, and our `.midiin('Port')` on a part (`'all'`: every input), which also plays a part armed
// for recording while it is armed (`midiMonitor`). Upstream's `@strudel/midi` needs WebMIDI, which a webview may
// not use, so these do what it does with the device calls replaced by messages to the
// extension host (src/extension/midi.ts). A note leaves here when the scheduler triggers
// it, about 100 ms before it sounds, with the host time it is due; the host's worker
// sends it then. Pure rules are in src/shared/midi.ts.
// @credits Strudel contributors
import { getControlName, getCps, getIsStarted, getPattern, getTime, getTriggerFunc, Hap, isPattern, noteToMidi, Pattern, ref, reify, silence, TimeSpan } from '@strudel/core';
import { getAudioContext } from '@strudel/webaudio';
import { ClockOffset, epochNow, findPort, hapMessages, type KnobOptions, knobOptions, MIDI_DEFAULTS, unifyMap, type MidiConfig, type MidiMap, type MidiOut, type MidiPorts } from '../shared/midi';
import { PAGE_PREFIX } from '../shared/diagnostics';
import { GM_DRUMS, type PadMap } from '../shared/gmDrums';
import { ANY_INPUT, type MidiMonitor, transpileWithMidiIn } from '../shared/midiIn';
import { LatencyStats, latencyLine, LOG_EVERY } from '../shared/midiLatency';
import { drumRowFor } from '../shared/midiRecord';
import type { FromWebview, ToWebview } from '../shared/protocol';
import { routeMidi } from './vibe';
import { sound } from './sound';

let post: (message: FromWebview) => void = () => undefined;
let log: (level: 'info' | 'warn' | 'error', message: string) => void = () => undefined;
const clock = new ClockOffset();
const maps = new Map<string, MidiMap>();
let ports: MidiPorts | undefined;
let portsWaiting: ((ports: MidiPorts) => void)[] = [];
let started = false;
let pingId = 0;
let outbox: MidiOut[] = [];
/** While a render plays the song with the speakers off, nothing goes out to the devices either. */
let muted = false;
/** The part armed for recording, heard through its chain while armed (`midiMonitor` from the host). */
let monitor: MidiMonitor | undefined;
/** How late notes played into a part are, from the host to the engine (src/shared/midiLatency.ts). */
const latency = { scheduled: new LatencyStats(), heard: new LatencyStats() };

export function setMidiMuted(on: boolean): void {
	muted = on;
}

export function initMidi(postMessage: (message: FromWebview) => void, logLine: typeof log): void {
	post = postMessage;
	log = logLine;
}

/** The scope of a song: these replace nothing upstream, as `@strudel/midi` is not loaded. */
export const midiScope = { midin, midikeys, midimaps, defaultmidimap, strdltnKeys };

/** A message of the host for MIDI. False when it is not one. */
export function midiMessage(message: ToWebview): boolean {
	switch (message.type) {
		case 'midiPorts':
			ports = message.ports;
			for (const resolve of portsWaiting.splice(0)) resolve(message.ports);
			return true;
		case 'midiPong':
			clock.add(message.sent, message.now, epochNow());
			return true;
		case 'midiIn':
			received(message.port, message.bytes, message.at);
			return true;
		case 'midiMonitor':
			monitor = message.chain === undefined || message.port === undefined ? undefined : { chain: message.chain, port: message.port };
			return true;
		case 'diagnose':
			// Not taken: the page's own lines follow (src/webview/diagnose.ts).
			log('info', PAGE_PREFIX + latencyLine(latency.scheduled.summary(), latency.heard.summary()));
			return false;
		default:
			return false;
	}
}

/** The song stopped: the host drops our queued events and turns our notes off. */
export function midiStopped(): void {
	if (started) post({ type: 'midiPanic' });
}

/** The first MIDI call of a song starts the bridge, and from then the clock is measured. */
function start(): void {
	if (started) return;
	started = true;
	const ping = () => post({ type: 'midiPing', id: ++pingId, sent: epochNow() });
	// A few close together for a first good guess, then one every few seconds.
	for (let i = 0; i < 5; i++) setTimeout(ping, i * 40);
	setInterval(ping, 5000);
}

function portList(): Promise<MidiPorts> {
	start();
	if (ports) return Promise.resolve(ports);
	return new Promise((resolve, reject) => {
		portsWaiting.push(resolve);
		setTimeout(() => reject(new Error('[midi] the extension host gave no MIDI ports. MIDI works on desktop VS Code only.')), 5000);
	});
}

/**
 * Host time of an AudioContext time, as heard: `getOutputTimestamp` says which context
 * time the speakers play at which performance time, so MIDI lines up with the sound and
 * not with the moment superdough schedules it. A silent page (the song sounds in the engine page) has no running
 * context: its scheduler's clock is the page's own, in seconds of `performance.now()`.
 */
function hostTime(audioTime: number): number {
	if (!sound.here) return performance.timeOrigin + audioTime * 1000 + clock.offset;
	const ac = getAudioContext();
	const stamp = ac.getOutputTimestamp?.();
	const perf =
		stamp?.performanceTime && stamp.contextTime !== undefined
			? stamp.performanceTime + (audioTime - stamp.contextTime) * 1000
			: performance.now() + (audioTime - ac.currentTime + (ac.outputLatency || 0) + (ac.baseLatency || 0)) * 1000;
	return performance.timeOrigin + perf + clock.offset;
}

function queue(events: MidiOut[]): void {
	// A silent page draws the song the engine page plays: the notes leave from there.
	if (muted || !sound.here) return;
	if (!outbox.length) {
		// The haps of one scheduler tick go in one message.
		queueMicrotask(() => {
			post({ type: 'midiOut', events: outbox });
			outbox = [];
		});
	}
	outbox.push(...events);
}

/** Said once per text, so a missing map does not fill the log at every note. */
const said = new Set<string>();
function sayOnce(message: string): void {
	if (said.has(message)) return;
	said.add(message);
	log('warn', message);
}

/**
 * A device name in double quotes, which Strudel reads as mini-notation: "MPK mini 3" is a pattern of three words in one
 * cycle. Its words joined again are the name. Upstream refuses such a pattern; we take it, as the name is what the
 * user meant. Undefined for a pattern that is not a plain list of words.
 */
function nameOf(value: unknown): unknown {
	if (!isPattern(value)) return value;
	// Mini-notation reads `a:b` as a list: "vibefm1:obervave" comes as ['vibefm1', 'obervave'] and is joined back with
	// the colon (without it the integration test saw the documented `.midi("vibefm1:obervave")` was refused).
	const plain = (w: unknown) => typeof w === 'string' || typeof w === 'number';
	const words = (value as any).firstCycle().map((hap: any) => (Array.isArray(hap.value) && hap.value.every(plain) ? hap.value.join(':') : hap.value));
	return words.length && words.every(plain) ? words.join(' ') : undefined;
}

(Pattern.prototype as any).midi = function (this: any, midiport?: string | number | Record<string, any>, options: Partial<MidiConfig> = {}) {
	midiport = nameOf(midiport) as typeof midiport;
	if (midiport === undefined && arguments.length && isPattern(arguments[0])) throw new Error(`.midi does not accept a pattern for the port. Pass the device name in single quotes, for example .midi('${ports?.outputs[0] ?? 'IAC Driver Bus 1'}')`);
	// For backward compatibility, as upstream: .midi({ port, isController, ... })
	if (midiport && typeof midiport === 'object') {
		const { port, isController = false, ...rest } = midiport;
		options = { isController, ...rest, ...options };
		midiport = port;
	}
	const config: MidiConfig = { ...MIDI_DEFAULTS, midiport: midiport as string | number | undefined, ...options };
	start();
	return this.onTrigger((hap: any, _now: number, cps: number, targetTime: number) => {
		hap.ensureObjectValue?.();
		const value = hap.value;
		try {
			const durationMs = (hap.duration.valueOf() / cps) * 1000;
			const cycleStart = hap.whole?.begin.valueOf() === 0;
			const messages = hapMessages(value, config, durationMs, maps, (n) => noteToMidi(n), cycleStart);
			const port = value.midiport ?? config.midiport;
			// `.midi("vibefm1:<id>")`: a VIBE firmware of this engine takes the MIDI, on the audio clock it plays on.
			const firmware = typeof port === 'string' ? /^vibefm1:(.+)$/i.exec(port.trim())?.[1] : undefined;
			if (firmware) {
				if (!muted && sound.here) void routeMidi(firmware, Number(value.orbit ?? 1), messages.map((m) => ({ bytes: m.bytes, at: targetTime + m.offset / 1000 })));
				return;
			}
			const at = hostTime(targetTime) + config.latencyMs;
			queue(messages.map((m) => ({ port, bytes: m.bytes, at: at + m.offset })));
		} catch (error) {
			sayOnce(`[midi] ${(error as Error).message}`);
		}
	});
};

/**
 * Configures the default midimap, used when no `midimap` is set.
 * @example defaultmidimap({ lpf: 74 })
 */
export function defaultmidimap(mapping: Record<string, any>): void {
	maps.set('default', unifyMap(mapping, getControlName));
}

const mapLoads: Record<string, Promise<any>> = {};

/** Named midimaps, picked with `.midimap('name')`. A string loads a `midimap.json`; `github:user/repo` from that repository. */
export async function midimaps(map: string | Record<string, Record<string, any>>): Promise<void> {
	if (typeof map === 'string') {
		let url = map;
		if (url.startsWith('github:')) {
			let repo = url.slice('github:'.length).replace(/\/$/, '');
			if (repo.split('/').length === 2) repo += '/main';
			url = `https://raw.githubusercontent.com/${repo}/midimap.json`;
		}
		mapLoads[url] ??= fetch(url).then((r) => r.json());
		map = await mapLoads[url];
	}
	if (map && typeof map === 'object') for (const [name, mapping] of Object.entries(map)) maps.set(name, unifyMap(mapping, getControlName));
}

/** The last value of each CC per input, 0 to 1, as a whole and per channel (1 to 16). */
const ccs: Record<string, Record<number, number>> = {};
const ccsByChannel: Record<string, Record<number, Record<number, number>>> = {};
/** What each midikeys() input does with a note; `ANY_INPUT` hears every input. `at`: when the host read it. */
const keyListeners: Record<string, (note: number, velocity: number, at?: number) => void> = {};

/** Sliders on knobs (main.ts): every CC of every input this page listens to. */
let controlChange: ((cc: number, value: number) => void) | undefined;
export function onControlChange(listener: (cc: number, value: number) => void): void {
	controlChange = listener;
}

/**
 * Listens to every MIDI input, for knobs: a song maps a knob by its CC alone, whatever
 * controller sends it. Rejects off desktop or with no host.
 */
export async function listenEverywhere(): Promise<number> {
	const list = await portList();
	for (const port of list.inputs) post({ type: 'midiListen', port });
	return list.inputs.length;
}

function received(port: string, bytes: number[], at?: number): void {
	const [statusByte = 0, a = 0, b = 0] = bytes;
	const kind = statusByte & 0xf0;
	const channel = (statusByte & 15) + 1;
	const portCcs = ccs[port];
	const portByChannel = ccsByChannel[port];
	if (kind === 0xb0) controlChange?.(a, b / 127);
	if (kind === 0xb0 && portCcs && portByChannel) {
		portCcs[a] = b / 127;
		(portByChannel[a] ??= {})[channel] = b / 127;
	} else if (kind === 0x90 && b > 0) {
		keyListeners[port]?.(a, b, at);
		if (port !== ANY_INPUT) keyListeners[ANY_INPUT]?.(a, b, at);
	}
}

/** `waitFor`: a name not connected now is listened to anyway (a keyboard plugged in later plays), with a warning. */
async function openInput(given: string | number | undefined, waitFor = false): Promise<string> {
	const input = nameOf(given) as string | number | undefined;
	if (input === undefined && isPattern(given)) throw new Error(`[midi] an input cannot be a pattern. Pass the device name in single quotes, for example midin('${ports?.inputs[0] ?? 'IAC Driver Bus 1'}')`);
	const list = await portList();
	// `.midiin('all')`: every input of the machine, as "All MIDI inputs" of REC IN; the host passes on what any sends.
	if (input === ANY_INPUT && !list.inputs.includes(ANY_INPUT)) {
		post({ type: 'midiListen', port: ANY_INPUT });
		return ANY_INPUT;
	}
	const name = findPort(list.inputs, input) ?? (waitFor && typeof input === 'string' ? input : undefined);
	const missing = `[midi] MIDI device "${input ?? ''}" not found. Connected: ${list.inputs.map((n) => `'${n}'`).join(' | ') || 'none'}`;
	if (!name) throw new Error(missing);
	if (!list.inputs.includes(name)) log('warn', `${missing}. Listening for it anyway.`);
	post({ type: 'midiListen', port: name });
	return name;
}

/**
 * Opens a MIDI input. Returns `cc(n, channel?)`, a pattern with the last value of CC `n`, 0 to 1. Ours, not upstream's:
 * `cc(n, { start: .8 })` is .8 until the knob first sends a value, so a song can sound before a knob is touched
 * (upstream's is 0 until then). `{ channel, start }` takes both.
 * @example const cc = await midin('MPK mini 3'); note("c a f e").lpf(cc(0).range(0, 1000))
 */
export async function midin(input?: string | number): Promise<(cc: number, second?: number | KnobOptions) => unknown> {
	const name = await openInput(input);
	ccs[name] ??= {};
	ccsByChannel[name] ??= {};
	return (cc: number, second?: number | KnobOptions) => {
		const { channel, start } = knobOptions(second);
		// `??`, not `||`: a knob turned all the way down is 0, and must stay 0, not jump back to `start`.
		return channel !== undefined ? ref(() => ccsByChannel[name]?.[cc]?.[channel] ?? start) : ref(() => ccs[name]?.[cc] ?? start);
	};
}

/** Notes played on a midikeys() input since the scheduler last asked. */
const keyHaps: Record<string, any[]> = {};

/**
 * Plays the notes of the haps that came from a key at once, as upstream does, rather than
 * waiting for the scheduler's next tick.
 */
function triggerKeys(name: string, cps: number, now: number, latencyCycles: number): number | undefined {
	const pattern = getPattern() as any;
	const trigger = getTriggerFunc() as any;
	if (!pattern || !trigger) return undefined;
	const t = now + latencyCycles;
	const haps = pattern.queryArc(t - 1e-6, t + 1e-6, { _cps: cps }).filter((hap: any) => hap.value?.midikey?.startsWith(`${name}_`));
	if (!haps.length) return undefined;
	const audioNow = getAudioContext().currentTime;
	let first: number | undefined;
	for (const hap of haps) {
		if (!hap.hasOnset()) continue;
		const at = audioNow + (hap.whole.begin - now) / cps;
		trigger(hap, at - audioNow, hap.duration / cps, cps, at);
		first ??= at;
	}
	return first ?? audioNow;
}

/** A note the host read at `hostAt` (its clock) has its sound scheduled now, to sound at `audioAt`: both delays kept. */
function measure(hostAt: number | undefined, audioAt: number): void {
	if (hostAt === undefined || !clock.known) return;
	latency.scheduled.add(epochNow() + clock.offset - hostAt);
	latency.heard.add(hostTime(audioAt) - hostAt);
	if (latency.scheduled.count % LOG_EVERY === 0) log('info', `[midi] ${latencyLine(latency.scheduled.summary(), latency.heard.summary())}`);
}

/**
 * Opens a MIDI keyboard. Returns `kb(noteLength?)`, a pattern of the notes being played,
 * each `noteLength` cycles long (superdough needs the length when a note starts).
 * @example const kb = await midikeys('KeyStep'); kb().s("tri")
 */
export function midikeys(input?: string | number): Promise<(noteLength?: unknown) => unknown> {
	return openKeys(input, false);
}

async function openKeys(input: string | number | undefined, waitFor: boolean): Promise<(noteLength?: unknown) => unknown> {
	const name = await openInput(input, waitFor);
	keyHaps[name] ??= [];
	keyListeners[name] = (note, velocity, hostAt) => {
		if (!getIsStarted()) return;
		const cps = (getCps() as number | undefined) ?? 0.5;
		const canTrigger = !!(getPattern() && getTriggerFunc());
		const latencySeconds = canTrigger ? 0.01 : 0.06;
		const now = getTime() as number;
		const t = now + latencySeconds * cps;
		const span = new TimeSpan(t, t);
		(keyHaps[name] ??= []).push(new Hap(span, span, { midikey: `${name}_${note}`, note, velocity: velocity / 127 }, {}));
		const sounds = canTrigger ? triggerKeys(name, cps, now, latencySeconds * cps) : undefined;
		if (sounds === undefined) return;
		keyHaps[name] = [];
		measure(hostAt, sounds);
	};
	return (noteLength: unknown = 0.5) => {
		const lengths = reify(noteLength) as any;
		return new Pattern((state: any) => {
			const haps = (keyHaps[name] ?? []).flatMap((hap: any) =>
				lengths.query(state.setSpan(hap.wholeOrPart())).map((lengthHap: any) => {
					const length = lengthHap.value ?? 0.5;
					const whole = new TimeSpan(hap.whole.begin, hap.whole.begin.add(length));
					const part = new TimeSpan(hap.part.begin, hap.part.begin.add(length));
					return new Hap(whole, part, hap.value, hap.combineContext(lengthHap));
				}),
			);
			if (state.controls.cyclist) keyHaps[name] = [];
			return haps;
		});
	};
}

/** The name the transpiled song calls `strdltnKeys` by (midiInTranspiled in src/shared/midiIn.ts). */
const KEYS = 'strdltnKeys';

/** Upstream's transpiler, then the parts with `.midiin('Port')` made to play that input. */
export function withMidiIn<T extends { output: string }>(transpile: (code: string, options?: unknown) => T): (code: string, options?: unknown) => T {
	return transpileWithMidiIn(transpile, KEYS, () => monitor);
}

/**
 * The notes played on `port` as the generator `call` of a part gives them: `note` and `n` as the MIDI note, `s` and
 * `sound` as the drum sound of the part's row for that note (`drumRowFor` through the part's `pads`), else its General
 * MIDI name. An input that is not there plays nothing and says so, so a song with a keyboard unplugged still plays.
 */
async function strdltnKeys(port: string, call: string, rows: string[], pads: PadMap = {}): Promise<unknown> {
	let keys: (noteLength?: unknown) => unknown;
	try {
		keys = await openKeys(port, true);
	} catch (error) {
		log('warn', `[midi] .midiin('${port}'): ${(error as Error).message}. The part plays nothing from it.`);
		return silence;
	}
	// @strudel/core has no types.
	const pattern = keys() as any;
	if (call === 'note' || call === 'n') return call === 'n' ? pattern.fmap((v: KeyValue) => ({ n: v.note, velocity: v.velocity, midikey: v.midikey })) : pattern;
	return pattern
		.fmap((v: KeyValue) => {
			const row = drumRowFor(v.note, rows, pads);
			const gm = Object.entries(GM_DRUMS).find(([, note]) => note === v.note)?.[0];
			return { s: row === undefined ? gm : rows[row], velocity: v.velocity, midikey: v.midikey };
		})
		.filterValues((v: { s?: string }) => v.s !== undefined);
}

interface KeyValue {
	note: number;
	velocity: number;
	midikey: string;
}
