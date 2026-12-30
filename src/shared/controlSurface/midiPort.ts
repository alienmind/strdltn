// The one interface between the control surfaces and MIDI, with a back end per place: the extension host's MIDI bridge
// (src/extension/surfaceMidi.ts), WebMIDI in a page (webMidi.ts) and simulated devices (simulator.ts).

export interface PortNames {
	inputs: string[];
	outputs: string[];
}

export interface SurfacePort {
	send(messages: number[][]): void;
	/** Sends `farewell` and lets the port go. */
	close(farewell: number[][]): void;
}

export interface SurfaceMidi {
	names(): PortNames;
	/** Calls back whenever a port comes or goes. */
	onNames(listener: () => void): () => void;
	/**
	 * Opens an input and an output as one port. Rejects when the device cannot be opened, for example while another
	 * program holds it. `farewell`: what the device gets when the back end ends before `close`.
	 * `receive` answers false for a message the surface leaves to the song, which the back end then treats as any input.
	 */
	open(input: string, output: string, receive: (bytes: number[]) => boolean, farewell: () => number[][]): Promise<SurfacePort>;
}
