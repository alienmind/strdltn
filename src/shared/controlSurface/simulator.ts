// Control surfaces without the hardware, for the tests and the test page: a device that answers as the makers' documents
// say, with hands to press and move its controls, and the lights it was told to show. It is written from the documents
// and not from the profiles: it reads the bytes that arrive, so a wrong number in a profile shows here.
import type { PortNames, SurfaceMidi, SurfacePort } from './midiPort.ts';

export interface SimulatedSurface {
	input: string;
	output: string;
	/** True after the message that gives the surface to a program, false after the one that gives it back. */
	readonly taken: boolean;
	/** The color index each pad shows, from the top left, by row. */
	pads(): number[][];
	/** The text of its screen, for the one that takes text. */
	readonly screen: [string, string];
	receive(bytes: readonly number[]): void;
	/** A hand on pad `column`, `row` from the top left: down and up. */
	press(column: number, row: number): number[][];
	/** A button by its controller number, on a channel from 1: down and up. */
	button(controller: number, channel?: number): number[][];
	hold(controller: number, down: boolean, channel?: number): number[][];
	/** Fader `index` at a position from 0 to 127, or an encoder turned by `value` steps. */
	level(index: number, value: number): number[][];
}

abstract class Device implements SimulatedSurface {
	abstract input: string;
	abstract output: string;
	taken = false;
	screen: [string, string] = ['', ''];
	protected readonly notes = new Map<number, number>();
	/** The notes of the pads, by row from the top. */
	protected abstract readonly layout: number[][];
	abstract receive(bytes: readonly number[]): void;
	abstract hold(controller: number, down: boolean, channel?: number): number[][];
	abstract level(index: number, value: number): number[][];

	pads(): number[][] {
		return this.layout.map((row) => row.map((note) => this.notes.get(note) ?? 0));
	}

	press(column: number, row: number): number[][] {
		const note = this.layout[row]?.[column];
		return note === undefined ? [] : [[0x90, note, 100], [0x90, note, 0]];
	}

	button(controller: number, channel?: number): number[][] {
		return [...this.hold(controller, true, channel), ...this.hold(controller, false, channel)];
	}
}

const run = (first: number) => Array.from({ length: 8 }, (_, i) => first + i);

export class SimulatedLaunchkey extends Device {
	input = 'MIDIIN2 (LKMK3 MIDI)';
	output = 'MIDIOUT2 (LKMK3 MIDI)';
	protected readonly layout = [run(96), run(112)];

	receive(bytes: readonly number[]): void {
		const [status = 0, data = 0, value = 0] = bytes;
		if (status === 0x9f && data === 12) {
			this.taken = value > 0;
			this.notes.clear();
		}
		if (!this.taken) return;
		if (status === 0x90) this.notes.set(data, value);
		// F0 00 20 29 02 12 04 row text F7: this is an 88, which ignores the header of the smaller ones.
		if (status === 0xf0 && bytes[5] === 0x12 && bytes[6] === 4 && (bytes[7] === 0 || bytes[7] === 1)) this.screen[bytes[7]] = String.fromCharCode(...bytes.slice(8, -1));
	}

	hold(controller: number, down: boolean, channel = 16): number[][] {
		return [[0xaf + channel, controller, down ? 127 : 0]];
	}

	level(index: number, value: number): number[][] {
		return [[0xbf, 53 + index, value]];
	}
}

export class SimulatedPush extends Device {
	input = 'MIDIIN2 (Ableton Push 3 MIDI)';
	output = 'MIDIOUT2 (Ableton Push 3 MIDI)';
	protected readonly layout = Array.from({ length: 8 }, (_, row) => run(92 - 8 * row));
	/** The value each button light was sent last, by controller. */
	readonly lights = new Map<number, number>();

	receive(bytes: readonly number[]): void {
		const [status = 0, data = 0, value = 0] = bytes;
		if (status === 0xf0 && [0x00, 0x21, 0x1d, 0x01, 0x01, 0x0a].every((b, i) => bytes[i + 1] === b)) this.taken = bytes[7] === 1;
		else if (this.taken && status === 0x90) this.notes.set(data, value);
		else if (this.taken && status === 0xb0) this.lights.set(data, value);
	}

	hold(controller: number, down: boolean): number[][] {
		return [[0xb0, controller, down ? 127 : 0]];
	}

	level(index: number, value: number): number[][] {
		return [[0xb0, 71 + index, value & 0x7f]];
	}
}

/** The simulated devices as a MIDI back end. `hand` carries what a device sends to whoever has its port open. */
export class SimulatedMidi implements SurfaceMidi {
	private readonly devices: SimulatedSurface[] = [];
	private readonly listeners = new Set<() => void>();
	private readonly receivers = new Map<string, (bytes: number[]) => void>();
	/** Inputs another program holds. */
	readonly held = new Set<string>();

	plug(device: SimulatedSurface): void {
		this.devices.push(device);
		this.listeners.forEach((listener) => listener());
	}

	unplug(device: SimulatedSurface): void {
		this.devices.splice(this.devices.indexOf(device), 1);
		this.listeners.forEach((listener) => listener());
	}

	hand(device: SimulatedSurface, messages: number[][]): void {
		for (const message of messages) this.receivers.get(device.input)?.(message);
	}

	names(): PortNames {
		return { inputs: this.devices.map((d) => d.input), outputs: this.devices.map((d) => d.output) };
	}

	onNames(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	async open(input: string, output: string, receive: (bytes: number[]) => boolean): Promise<SurfacePort> {
		const device = this.devices.find((d) => d.input === input && d.output === output);
		if (!device || this.held.has(input)) throw new Error('already open');
		this.receivers.set(input, receive);
		const send = (messages: number[][]) => messages.forEach((message) => device.receive(message));
		return {
			send,
			close: (farewell) => {
				this.receivers.delete(input);
				send(farewell);
			},
		};
	}
}
