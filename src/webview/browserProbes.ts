// What the browser of the song's page can do, tried once at the start and written to the log: MIDI, the sound cards,
// WebGPU. Each request may be refused or never answer; the log says which.
type Log = (level: 'info', message: string) => void;

/** The parts of Web MIDI and WebGPU read here: the DOM types of this TypeScript have neither on navigator. */
interface Port {
	name?: string;
}
interface BrowserApis {
	requestMIDIAccess(): Promise<{ inputs: Map<string, Port>; outputs: Map<string, Port> }>;
	gpu: { requestAdapter(): Promise<{ isFallbackAdapter?: boolean; info?: { isFallbackAdapter?: boolean } } | null> };
}

/** Tries MIDI, the audio outputs and WebGPU, and logs each outcome. */
export function probeBrowser(log: Log): void {
	const probe = (name: string, attempt: () => Promise<string>) => tryOne(log, name, attempt);
	void probe('midi', async () => {
		const access = await (navigator as unknown as BrowserApis).requestMIDIAccess();
		return `outputs=[${[...access.outputs.values()].map((port) => port.name).join(', ')}] inputs=[${[...access.inputs.values()].map((port) => port.name).join(', ')}]`;
	});
	// Which sound cards can the engine send its sound to? Labels are empty until the
	// page may use a microphone, so the count is the first thing to look at.
	void probe('audio outputs', async () => {
		const devices = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'audiooutput');
		return `${devices.length} [${devices.map((device) => device.label || '(no label)').join(', ')}] setSinkId=${'setSinkId' in AudioContext.prototype}`;
	});
	void probe('webgpu', async () => {
		const adapter = await (navigator as unknown as BrowserApis).gpu.requestAdapter();
		return adapter ? `adapter ok, fallback=${adapter.isFallbackAdapter ?? adapter.info?.isFallbackAdapter}` : 'no adapter';
	});
}

/** Tries one browser capability and logs what happened. A request that never answers is reported too. */
async function tryOne(log: Log, name: string, attempt: () => Promise<string>): Promise<void> {
	const outcome = await Promise.race([
		attempt().catch((error: Error) => `refused: ${error?.name}: ${error?.message}`),
		new Promise<string>((resolve) => setTimeout(() => resolve('no answer after 5 s'), 5000)),
	]);
	log('info', `${name}: ${outcome}`);
}
