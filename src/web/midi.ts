// MIDI for the host's code, which runs in a worker and has none: the ports of the page's Web MIDI. The browser asks the
// user before it gives them, so nothing is asked until the user clicks for it, unless they said yes on an earlier visit.
import type { ToMidiWorker } from '../desktop/midi-worker';
import { findPort, type MidiOut, type MidiPorts } from '../shared/midi';
import type { Host } from './host';

/** The user turned it off: then it stays off on the next visit too, also when the browser still allows it. */
const OFF = 'strdltn.midiOff';
/** The devices get their last message before their ports close. */
const FAREWELL_MS = 300;

/** The time of the events is the computer's; Web MIDI wants the page's. */
const pageTime = (at: number) => at - performance.timeOrigin;

export class PageMidi {
	private access: MIDIAccess | undefined;
	private readonly wanted = new Set<string>();
	private readonly missing = new Set<string>();
	private readonly used = new Set<MIDIOutput>();
	private sent = 0;

	constructor(
		private readonly host: Host,
		private readonly changed: (state: 'closed' | 'open' | 'refused') => void,
		/** A control surface has a screen and lights, which take system messages: the browser asks for those apart. */
		private readonly sysex: () => boolean,
	) {
		host.on('midi', ({ message }) => this.receive(message));
	}

	private receive(message: ToMidiWorker): void {
		switch (message.type) {
			case 'send':
				return this.send(message.events);
			case 'listen':
				return this.listen(message.port);
			case 'openSurface':
				return this.openSurface(message);
			case 'direct':
				return this.direct(message.port, message.messages);
			case 'closeSurface':
				return this.close(message.input);
			case 'panic':
				return this.panic();
			case 'stats':
				return this.host.post({ type: 'midi', message: { type: 'stats', sent: this.sent, late: { p50: 0, max: 0 } } });
		}
	}

	static get here(): boolean {
		return 'requestMIDIAccess' in navigator;
	}

	get on(): boolean {
		return !!this.access;
	}

	/** Without a question to the user: only when the browser gave the ports before, and the user did not turn them off. */
	async openIfAllowed(): Promise<void> {
		if (localStorage.getItem(OFF)) return;
		// Firefox does not know the name of this permission: then a click opens the ports.
		const state = await navigator.permissions.query({ name: 'midi', sysex: this.sysex() } as unknown as PermissionDescriptor).then((status) => status.state, () => 'prompt');
		if (PageMidi.here && state === 'granted') await this.open();
	}

	async open(): Promise<void> {
		localStorage.removeItem(OFF);
		if (this.access) return this.sendPorts();
		try {
			this.access = await navigator.requestMIDIAccess({ sysex: this.sysex() });
		} catch (error) {
			this.log('warn', `MIDI was not allowed: ${(error as Error).message}`);
			return this.changed('refused');
		}
		this.access.addEventListener('statechange', () => this.access && this.sendPorts());
		this.changed('open');
		this.sendPorts();
	}

	/** Lets every device go, so another program can have it. */
	async letGo(): Promise<void> {
		const { access } = this;
		if (!access) return;
		localStorage.setItem(OFF, 'yes');
		this.panic();
		// Without its input a control surface is gone for the host, which then sends what gives it back.
		this.host.post({ type: 'midi', message: { type: 'ports', ports: { inputs: [], outputs: this.ports.outputs } } });
		await new Promise((resolve) => setTimeout(resolve, FAREWELL_MS));
		this.access = undefined;
		this.used.clear();
		this.sendPorts();
		for (const input of access.inputs.values()) input.onmidimessage = null;
		await Promise.all([...access.inputs.values(), ...access.outputs.values()].map((port) => port.close()));
		this.changed('closed');
	}

	private get ports(): MidiPorts {
		const names = (map: ReadonlyMap<string, MIDIPort> | undefined) => [...(map?.values() ?? [])].filter((port) => port.state === 'connected').map((port) => port.name ?? port.id);
		return { inputs: names(this.access?.inputs), outputs: names(this.access?.outputs) };
	}

	private sendPorts(): void {
		this.missing.clear();
		this.host.post({ type: 'midi', message: { type: 'ports', ports: this.ports } });
		for (const port of this.wanted) this.listen(port);
	}

	/** An empty name asks for the ports only. */
	private listen(name: string): void {
		if (!name) {
			if (this.access) this.sendPorts();
			return;
		}
		this.wanted.add(name);
		for (const input of this.access?.inputs.values() ?? []) {
			if (input.name !== name) continue;
			input.onmidimessage = ({ data, timeStamp }) => {
				// Clock and active sensing come many times a second and nothing here reads them.
				if (data && data[0]! < 0xf0) this.host.post({ type: 'midi', message: { type: 'input', port: name, bytes: [...data], at: performance.timeOrigin + timeStamp } });
			};
		}
	}

	private openSurface({ input, output }: Extract<ToMidiWorker, { type: 'openSurface' }>): void {
		this.listen(input);
		const { inputs, outputs } = this.ports;
		const there = inputs.includes(input) && outputs.includes(output);
		const error = !there ? 'the port is not there' : this.access?.sysexEnabled ? undefined : 'the browser was not asked for system messages: reload the page and click MIDI';
		this.host.post({ type: 'midi', message: { type: 'surface', input, ...(error ? { error } : {}) } });
	}

	/** At once and in order, beside what a song sends for later. */
	private direct(name: string, messages: number[][]): void {
		const output = this.output(name);
		for (const bytes of messages) output?.send(bytes);
	}

	private close(name: string): void {
		this.wanted.delete(name);
		for (const input of this.access?.inputs.values() ?? []) if (input.name === name) input.onmidimessage = null;
	}

	private output(name: MidiOut['port']): MIDIOutput | undefined {
		const found = findPort(this.ports.outputs, name);
		return [...(this.access?.outputs.values() ?? [])].find((port) => port.name === found);
	}

	private send(events: MidiOut[]): void {
		for (const { port, bytes, at } of events) {
			const output = this.output(port);
			if (output) {
				this.used.add(output);
				output.send(bytes, Math.max(0, pageTime(at)));
				this.sent++;
			} else if (!this.missing.has(String(port))) {
				this.missing.add(String(port));
				this.log('warn', this.access ? `MIDI output "${port ?? ''}" not found. Outputs: ${this.ports.outputs.join(', ') || 'none'}` : 'The song sends MIDI: click MIDI in the line at the bottom to connect your devices.');
			}
		}
	}

	/** What was sent for later is taken back, and every note ends. */
	private panic(): void {
		for (const output of this.used) {
			(output as MIDIOutput & { clear?(): void }).clear?.();
			for (let channel = 0; channel < 16; channel++) output.send([0xb0 | channel, 123, 0]);
		}
	}

	private log(level: 'warn' | 'error', message: string): void {
		this.host.post({ type: 'midi', message: { type: 'log', level, message } });
	}
}
