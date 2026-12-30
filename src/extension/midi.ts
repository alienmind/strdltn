// The MIDI bridge of the extension host. A webview may not use MIDI, so every engine that
// plays MIDI talks to this, and this to the worker thread that owns the ports
// (midi-worker.ts). The worker starts with the first MIDI message of a song, so a song
// without MIDI never loads the native module. The module comes with the extension for the
// platforms in native.json (midiNative.ts); on another the worker does not start.
import * as path from 'node:path';
import { Worker } from 'node:worker_threads';
import * as vscode from 'vscode';
import { describeMidi, epochNow, type MidiOut, type MidiPorts } from '../shared/midi';
import { ANY_INPUT } from '../shared/midiIn';
import { MIDI_BINARY_ENV } from '../shared/nativeBinaries';
import type { FromWebview, ToWebview } from '../shared/protocol';
import type { FromMidiWorker, ToMidiWorker } from './midi-worker';
import { changePriority, PRIORITY_HIGH } from './processPriority';

type MidiMessage = Extract<FromWebview, { type: 'midiPing' | 'midiOut' | 'midiListen' | 'midiPanic' }>;

export function isMidiMessage(message: FromWebview): message is MidiMessage {
	return message.type === 'midiPing' || message.type === 'midiOut' || message.type === 'midiListen' || message.type === 'midiPanic';
}

interface Client {
	post(message: ToWebview): void;
	listens: Set<string>;
}

export class MidiBridge implements vscode.Disposable {
	private worker: Worker | undefined;
	private readonly clients = new Map<string, Client>();
	private ports: MidiPorts | undefined;
	private readonly portsChanged = new vscode.EventEmitter<MidiPorts>();
	/** For the Browser: the ports, whenever they change. */
	readonly onPorts = this.portsChanged.event;
	private readonly inputHeard = new vscode.EventEmitter<{ port: string; bytes: number[]; at: number }>();
	/** Every message of an open input, whether a song listens or not: the clip editors record from it. */
	readonly onInput = this.inputHeard.event;
	private readonly outSent = new vscode.EventEmitter<MidiOut[]>();
	/** Every event a song sends, before the worker picks its port: the note LEDs of the Faders view's MIDI strips. */
	readonly onOut = this.outSent.event;
	/** The views were told once that MIDI is not available here. */
	private missingSaid = false;
	/** The open control surfaces, by input. */
	private readonly surfaces = new Map<string, { output: string; receive(bytes: number[]): boolean; farewell(): number[][]; opened(error?: string): void }>();
	private readonly surfacesLost = new vscode.EventEmitter<void>();
	/** The worker ended with the ports of the control surfaces. The next list of ports is the time to open them again. */
	readonly onSurfacesLost = this.surfacesLost.event;
	private statsWaiting: ((stats: Extract<FromMidiWorker, { type: 'stats' }>) => void)[] = [];

	/** The setting strdltn.midi.debug: every message in and out goes to the Output as text. */
	private debug = false;
	/** The priority the extension host had before strdltn.midi.highPriority raised it. */
	private priorityBefore: number | undefined;
	private readonly disposables: vscode.Disposable[] = [];

	constructor(
		private readonly dist: string,
		private readonly output: vscode.OutputChannel,
		/** node-midi's binary for this machine; undefined where there is none, and in a remote window. */
		private readonly binary: string | undefined,
	) {
		this.readDebug();
		this.disposables.push(
			vscode.workspace.onDidChangeConfiguration((e) => {
				if (e.affectsConfiguration('strdltn.midi.debug')) this.readDebug();
				if (e.affectsConfiguration('strdltn.midi.highPriority')) this.applyPriority();
			}),
			vscode.commands.registerCommand('strdltn.midi.toggleDebug', () => this.toggleDebug()),
		);
	}

	/** The command: every message in and out as text in Output > strdltn, or no longer. */
	private async toggleDebug(): Promise<void> {
		const config = vscode.workspace.getConfiguration('strdltn.midi');
		const on = !config.get<boolean>('debug', false);
		await config.update('debug', on, vscode.ConfigurationTarget.Global);
		if (on) this.output.show(true);
		void vscode.window.showInformationMessage(on ? 'MIDI messages now show in Output > strdltn.' : 'MIDI messages no longer show in the Output.');
	}

	/**
	 * The setting strdltn.midi.highPriority, off by default, and only while the worker runs.
	 * High priority removed MIDI's late notes of 20 to 80 ms when measured, but it is the
	 * priority of the whole extension host, so every other extension in it is raised too.
	 * That is why it sits behind a setting.
	 */
	private applyPriority(): void {
		const want = !!this.worker && vscode.workspace.getConfiguration('strdltn.midi').get<boolean>('highPriority', false);
		try {
			if (want && this.priorityBefore === undefined) {
				this.priorityBefore = changePriority(undefined, PRIORITY_HIGH);
				this.output.appendLine('[midi] the extension host runs at high priority');
			} else if (!want && this.priorityBefore !== undefined) {
				changePriority(undefined, this.priorityBefore);
				this.priorityBefore = undefined;
				this.output.appendLine('[midi] the extension host is back to its own priority');
			}
		} catch (error) {
			this.output.appendLine(`[midi] priority not changed: ${(error as Error).message}`);
		}
	}

	private readDebug(): void {
		this.debug = vscode.workspace.getConfiguration('strdltn.midi').get<boolean>('debug', false);
		if (!this.debug) return;
		this.output.appendLine('[midi] debug on: every MIDI message in and out is written here. Every input is opened, so a controller shows even when no song listens to it.');
		this.listenAll();
	}

	/** While debugging or a song listens to every input, every input is opened: a controller then shows here before a song calls midin(). */
	private listenAll(): void {
		const wanted = this.debug || [...this.clients.values()].some((client) => client.listens.has(ANY_INPUT));
		if (!wanted || !this.ports || !this.start()) return;
		for (const port of this.ports.inputs) this.send({ type: 'listen', port });
	}

	/** A message from an engine. `id` names the engine; `post` answers it. */
	receive(id: string, post: (message: ToWebview) => void, message: MidiMessage): void {
		let client = this.clients.get(id);
		if (!client) {
			client = { post, listens: new Set() };
			this.clients.set(id, client);
		}
		switch (message.type) {
			case 'midiPing':
				// Answered before anything else, so the host's time is read as early as it can be.
				post({ type: 'midiPong', id: message.id, sent: message.sent, now: epochNow() });
				if (this.start() && this.ports) post({ type: 'midiPorts', ports: this.ports });
				break;
			case 'midiOut':
				if (this.debug) for (const e of message.events) this.output.appendLine(`[midi] out -> ${e.port ?? '(first output)'}: ${describeMidi(e.bytes)}`);
				this.send({ type: 'send', source: id, events: message.events });
				this.outSent.fire(message.events);
				break;
			case 'midiListen':
				client.listens.add(message.port);
				// `.midiin('all')`: every input of the machine, also one plugged in later (`listenAll` on new ports).
				if (message.port === ANY_INPUT) for (const port of this.ports?.inputs ?? []) this.send({ type: 'listen', port });
				else this.send({ type: 'listen', port: message.port });
				break;
			case 'midiPanic':
				this.send({ type: 'panic', source: id });
				break;
		}
	}

	/** An engine went away: its notes stop. */
	forget(id: string): void {
		if (!this.clients.delete(id)) return;
		this.send({ type: 'panic', source: id });
	}

	/** MIDI learn waits here for the next CC, or note on, of any input (or of `port` only). */
	private capture?: { kind: 0xb0 | 0x90; port?: string; finish: (result: number | 'cancelled' | undefined) => void };

	/**
	 * The next CC of any input, for MIDI learn: every input is opened for it. Undefined when
	 * nothing moved within `timeoutMs`, 'noMidi' when MIDI does not load here. A second call
	 * replaces the first, which then ends 'cancelled': its caller says nothing, as the newer
	 * learn speaks for itself.
	 */
	captureCC(timeoutMs: number): Promise<number | 'noMidi' | 'cancelled' | undefined> {
		return this.captureNext(0xb0, timeoutMs);
	}

	/**
	 * The next note on, for a drum pad in map mode: as `captureCC`, and cancelled the same ways. `port`: only that input
	 * (REC IN of Music Controls); undefined or 'all' takes every input.
	 */
	captureNote(timeoutMs: number, port?: string): Promise<number | 'noMidi' | 'cancelled' | undefined> {
		return this.captureNext(0x90, timeoutMs, port === 'all' || port === 'keys' ? undefined : port);
	}

	private async captureNext(kind: 0xb0 | 0x90, timeoutMs: number, port?: string): Promise<number | 'noMidi' | 'cancelled' | undefined> {
		const ports = await this.listPorts();
		if (!ports) return 'noMidi';
		for (const input of ports.inputs) this.send({ type: 'listen', port: input });
		this.capture?.finish('cancelled');
		return new Promise((resolve) => {
			const timer = setTimeout(() => finish(undefined), timeoutMs);
			const finish = (result: number | 'cancelled' | undefined) => {
				clearTimeout(timer);
				if (this.capture?.finish === finish) this.capture = undefined;
				resolve(result);
			};
			this.capture = { kind, port, finish };
		});
	}

	/** A waiting learn takes this message: a CC for a knob, a note on (velocity above 0) for a pad. */
	private captured(port: string, bytes: number[]): void {
		const capture = this.capture;
		const [status = 0, data1 = 0, data2 = 0] = bytes;
		if (!capture || (capture.port !== undefined && capture.port !== port) || (status & 0xf0) !== capture.kind) return;
		if (capture.kind === 0x90 && !(data2 > 0)) return;
		capture.finish(data1);
	}

	/** Ends a waiting MIDI learn with 'cancelled': map mode went off, so a knob moved later must not map anything. */
	cancelCapture(): void {
		this.capture?.finish('cancelled');
	}

	/** Every port of the machine, starting the worker if it is not running. Undefined when MIDI does not load here. */
	async listPorts(): Promise<MidiPorts | undefined> {
		if (!this.start()) {
			if (!vscode.env.remoteName && !this.missingSaid) this.portsChanged.fire({ outputs: [], inputs: [], missing: true });
			this.missingSaid = true;
			return undefined;
		}
		if (this.ports) return this.ports;
		return new Promise((resolve) => {
			const done = this.onPorts((ports) => {
				done.dispose();
				resolve(ports);
			});
			setTimeout(() => resolve(this.ports), 3000);
		});
	}

	/** Finds a connected MIDI output whose name contains `hint` (case-insensitive). */
	findOutput(hint: string): string | undefined {
		const needle = hint.toLowerCase();
		return this.ports?.outputs.find((name) => name.toLowerCase().includes(needle));
	}

	/** Sends a single time-limited preview note (A3 / MIDI 57) to a real hardware synth over MIDI. */
	private previewTimer?: ReturnType<typeof setTimeout>;
	async previewNote(portHint: string, durationMs: number): Promise<string | undefined> {
		this.stopPreview();
		const ports = await this.listPorts();
		const needle = portHint.toLowerCase();
		const port = ports?.outputs.find((name) => name.toLowerCase().includes(needle));
		if (!port) return undefined;
		const now = epochNow();
		this.send({
			type: 'send',
			source: 'browser-preview',
			events: [
				{ port, bytes: [0x90, 57, 100], at: now + 10 },
				{ port, bytes: [0x80, 57, 0], at: now + 10 + Math.max(150, durationMs) },
			],
		});
		this.previewTimer = setTimeout(() => {
			this.previewTimer = undefined;
		}, durationMs + 100);
		return port;
	}

	/** Stops any active hardware MIDI preview note immediately. */
	stopPreview(): void {
		if (this.previewTimer) {
			clearTimeout(this.previewTimer);
			this.previewTimer = undefined;
		}
		if (this.worker) this.send({ type: 'panic', source: 'browser-preview' });
	}

	/**
	 * Opens inputs for a recording: every input (`all`) or the one named. Returns the inputs of the machine, or
	 * undefined where MIDI does not load (a remote host, a platform without the binary).
	 */
	async listenInputs(input: string): Promise<string[] | undefined> {
		const ports = await this.listPorts();
		if (!ports) return undefined;
		for (const port of ports.inputs) if (input === 'all' || port === input) this.send({ type: 'listen', port });
		return ports.inputs;
	}

	/** The inputs seen so far, without starting the worker. */
	knownInputs(): string[] {
		return this.ports?.inputs ?? [];
	}

	/**
	 * MIDI bytes as if input `port` had sent them, taken where the worker's input messages are taken, so a recording
	 * hears them as it hears a keyboard. For the integration test, which has no hardware.
	 */
	inject(port: string, bytes: number[]): void {
		this.fromWorker({ type: 'input', port, bytes, at: epochNow() });
	}

	/** MIDI bytes to an output at once, outside any song. `midiSend` of the test API. */
	async sendNow(port: string, bytes: number[]): Promise<boolean> {
		if (!(await this.listPorts())) return false;
		this.send({ type: 'send', source: 'capture', events: [{ port, bytes, at: epochNow() }] });
		return true;
	}

	/** For the integration test: how many events went out and how late. */
	stats(): Promise<Extract<FromMidiWorker, { type: 'stats' }> | undefined> {
		if (!this.worker) return Promise.resolve(undefined);
		return new Promise((resolve) => {
			this.statsWaiting.push(resolve);
			this.send({ type: 'stats' });
		});
	}

	/** Temporarily closes all MIDI ports by terminating the MIDI worker (needed on Windows before exclusive SysEx flashing). */
	async suspend(): Promise<void> {
		this.stopPreview();
		const worker = this.worker;
		if (!worker) return;
		this.leaveSurfaces();
		this.send({ type: 'panic' });
		this.worker = undefined;
		await new Promise((r) => setTimeout(r, 60));
		await worker.terminate().catch(() => undefined);
		this.applyPriority();
		await new Promise((r) => setTimeout(r, 120));
		this.output.appendLine('[midi] bridge suspended for hardware firmware flashing');
	}

	/**
	 * Opens the ports of a control surface for it alone: what its pads and faders send is no note of a keyboard, so
	 * recording, `.midiin('all')` and MIDI learn do not hear it. Only what `receive` answers false to (the pots of a
	 * Launchkey) goes on as the input of a controller does. `farewell` goes out when the bridge ends first.
	 */
	async openSurface(input: string, output: string, receive: (bytes: number[]) => boolean, farewell: () => number[][]): Promise<void> {
		if (!(await this.listPorts())) throw new Error('MIDI is not available here');
		this.surfaces.get(input)?.opened('opened again');
		const error = await new Promise<string | undefined>((opened) => {
			this.surfaces.set(input, { output, receive, farewell, opened });
			this.send({ type: 'openSurface', input, output });
		});
		if (error === undefined) return;
		this.closeSurface(input);
		throw new Error(error);
	}

	/** Messages to a port at once and in order: the lights and the screen of a control surface. */
	direct(port: string, messages: number[][]): void {
		if (messages.length) this.send({ type: 'direct', port, messages });
	}

	closeSurface(input: string): void {
		const surface = this.surfaces.get(input);
		if (!surface) return;
		this.surfaces.delete(input);
		this.send({ type: 'closeSurface', input, output: surface.output });
	}

	/** Gives the control surfaces back before the worker ends. */
	private leaveSurfaces(): void {
		for (const { output, farewell } of this.surfaces.values()) this.direct(output, farewell());
		this.surfaces.clear();
		this.surfacesLost.fire();
	}

	/** Restarts the MIDI worker after hardware flashing completes. */
	resume(): void {
		if (!vscode.env.remoteName) void this.listPorts();
	}

	dispose(): void {
		this.leaveSurfaces();
		this.send({ type: 'panic' });
		const worker = this.worker;
		this.worker = undefined;
		// The panic needs a moment to go out before the thread ends.
		setTimeout(() => void worker?.terminate(), 50);
		this.applyPriority();
		this.portsChanged.dispose();
		this.inputHeard.dispose();
		this.disposables.forEach((d) => d.dispose());
	}

	/**
	 * The environment of a thread that loads @julusian/midi: the path of the binary. Undefined where MIDI is not
	 * available (a remote window, a platform without the binary).
	 */
	workerEnv(): NodeJS.ProcessEnv | undefined {
		return this.binary ? { ...process.env, [MIDI_BINARY_ENV]: this.binary } : undefined;
	}

	private start(): boolean {
		if (this.worker) return true;
		const env = this.workerEnv();
		if (!env) return false;
		try {
			const worker = new Worker(path.join(this.dist, 'midi-worker.cjs'), { env });
			worker.on('message', (message: FromMidiWorker) => this.fromWorker(message));
			worker.on('error', (error) => this.output.appendLine(`[midi] error: ${error.message}`));
			worker.on('exit', (code) => {
				if (this.worker === worker) {
					this.worker = undefined;
					this.surfaces.clear();
					this.surfacesLost.fire();
				}
				this.applyPriority();
				this.output.appendLine(`[midi] the worker ended (${code})`);
			});
			this.worker = worker;
			this.output.appendLine('[midi] bridge started');
			this.applyPriority();
			return true;
		} catch (error) {
			this.output.appendLine(`[midi] does not start: ${(error as Error).message}`);
			return false;
		}
	}

	/** A message of a control surface goes to it alone. False: it goes on to the song. */
	private surfaceInput({ port, bytes }: Extract<FromMidiWorker, { type: 'input' }>): boolean {
		const surface = this.surfaces.get(port);
		if (!surface) return false;
		const taken = surface.receive(bytes);
		if (taken && this.debug) this.output.appendLine(`[midi] in <- ${port}: ${describeMidi(bytes)}   (control surface)`);
		return taken;
	}

	private send(message: ToMidiWorker): void {
		this.worker?.postMessage(message);
	}

	private fromWorker(message: FromMidiWorker): void {
		switch (message.type) {
			case 'ports':
				this.ports = message.ports;
				this.output.appendLine(`[midi] outputs: ${message.ports.outputs.join(', ') || 'none'}; inputs: ${message.ports.inputs.join(', ') || 'none'}`);
				for (const client of this.clients.values()) client.post({ type: 'midiPorts', ports: message.ports });
				this.portsChanged.fire(message.ports);
				this.listenAll();
				break;
			case 'surface':
				this.surfaces.get(message.input)?.opened(message.error);
				break;
			case 'input':
				if (this.surfaceInput(message)) break;
				this.captured(message.port, message.bytes);
				if (this.debug) {
					const heard = [...this.clients.values()].some((client) => client.listens.has(message.port));
					this.output.appendLine(`[midi] in <- ${message.port}: ${describeMidi(message.bytes)}${heard ? '' : '   (no song listens to this device)'}`);
				}
				for (const client of this.clients.values()) if (client.listens.has(message.port) || client.listens.has(ANY_INPUT)) client.post({ type: 'midiIn', port: message.port, bytes: message.bytes, at: message.at });
				this.inputHeard.fire({ port: message.port, bytes: message.bytes, at: message.at });
				break;
			case 'stats':
				for (const resolve of this.statsWaiting.splice(0)) resolve(message);
				break;
			case 'log':
				this.output.appendLine(`[midi] ${message.level}: ${message.message}`);
				break;
		}
	}
}
