// The extension host's MIDI as the back end of the control surfaces (src/shared/controlSurface/midiPort.ts). The ports
// go through the MIDI bridge's worker, which holds every port VS Code has open, so a port is never opened twice.
import type { PortNames, SurfaceMidi, SurfacePort } from '../shared/controlSurface/midiPort';
import type { MidiBridge } from './midi';

export class BridgeSurfaceMidi implements SurfaceMidi {
	private last: PortNames = { inputs: [], outputs: [] };

	constructor(private readonly midi: MidiBridge) {}

	names(): PortNames {
		return this.last;
	}

	onNames(listener: () => void): () => void {
		const listening = this.midi.onPorts(({ inputs, outputs }) => {
			this.last = { inputs, outputs };
			listener();
		});
		const losing = this.midi.onSurfacesLost(() => {
			this.last = { inputs: [], outputs: [] };
			listener();
		});
		// The ports come with the next message of the worker, which looks for new ones from then on.
		void this.midi.listPorts();
		return () => {
			listening.dispose();
			losing.dispose();
		};
	}

	async open(input: string, output: string, receive: (bytes: number[]) => boolean, farewell: () => number[][]): Promise<SurfacePort> {
		await this.midi.openSurface(input, output, receive, farewell);
		return {
			send: (messages) => this.midi.direct(output, messages),
			close: (last) => {
				this.midi.direct(output, last);
				this.midi.closeSurface(input);
			},
		};
	}
}
