// MIDI for the host's code, which runs in a worker and has none: the ports of the page's Web MIDI. The browser asks the
// user before it gives them, so nothing is asked until the user clicks for it, unless they said yes on an earlier visit.
import { findPort, type MidiOut, type MidiPorts } from '../shared/midi';
import type { Host } from './host';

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
	) {
		host.on('midi', ({ message }) => {
			if (message.type === 'send') this.send(message.events);
			else if (message.type === 'listen') this.listen(message.port);
			else if (message.type === 'panic') this.panic();
			else host.post({ type: 'midi', message: { type: 'stats', sent: this.sent, late: { p50: 0, max: 0 } } });
		});
	}

	static get here(): boolean {
		return 'requestMIDIAccess' in navigator;
	}

	/** Without a question to the user: only when the browser gave the ports before. */
	async openIfAllowed(): Promise<void> {
		// Firefox does not know the name of this permission: then a click opens the ports.
		const state = await navigator.permissions.query({ name: 'midi' as PermissionName }).then((status) => status.state, () => 'prompt');
		if (PageMidi.here && state === 'granted') await this.open();
	}

	async open(): Promise<void> {
		if (this.access) return this.sendPorts();
		try {
			this.access = await navigator.requestMIDIAccess({ sysex: false });
		} catch (error) {
			this.log('warn', `MIDI was not allowed: ${(error as Error).message}`);
			return this.changed('refused');
		}
		this.access.addEventListener('statechange', () => this.sendPorts());
		this.changed('open');
		this.sendPorts();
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
