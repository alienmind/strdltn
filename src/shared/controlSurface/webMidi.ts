// WebMIDI as the back end of the control surfaces, for a page of its own in a browser that has it (Chrome, Edge, Opera,
// Firefox; not Safari, and not a webview of VS Code). The page asks for the access: `sysex` lets a Push into User mode
// and writes the Launchkey's screen, and the browser asks the user about it.
import type { PortNames, SurfaceMidi, SurfacePort } from './midiPort.ts';

const isSysex = (message: number[]) => message[0] === 0xf0;

export class WebSurfaceMidi implements SurfaceMidi {
	private readonly access: MIDIAccess;

	constructor(access: MIDIAccess) {
		this.access = access;
	}

	names(): PortNames {
		const connected = (ports: Iterable<MIDIPort>) => [...ports].filter((port) => port.state === 'connected').map((port) => port.name ?? '');
		return { inputs: connected(this.access.inputs.values()), outputs: connected(this.access.outputs.values()) };
	}

	onNames(listener: () => void): () => void {
		this.access.addEventListener('statechange', listener);
		return () => this.access.removeEventListener('statechange', listener);
	}

	async open(inputName: string, outputName: string, receive: (bytes: number[]) => boolean, farewell: () => number[][]): Promise<SurfacePort> {
		const input = [...this.access.inputs.values()].find((port) => port.name === inputName);
		const output = [...this.access.outputs.values()].find((port) => port.name === outputName);
		if (!input || !output) throw new Error('the port is gone');
		await Promise.all([input.open(), output.open()]);
		const send = (messages: number[][]) => {
			// A browser throws on SysEx it did not allow; the pads and the faders work without it.
			for (const message of messages) if (output.state === 'connected' && (this.access.sysexEnabled || !isSysex(message))) output.send(message);
		};
		const onMessage = (event: MIDIMessageEvent) => event.data && receive([...event.data]);
		input.addEventListener('midimessage', onMessage);
		const leaving = () => send(farewell());
		window.addEventListener('pagehide', leaving);
		return {
			send,
			close: (last) => {
				window.removeEventListener('pagehide', leaving);
				input.removeEventListener('midimessage', onMessage);
				send(last);
				void input.close();
				void output.close();
			},
		};
	}
}
