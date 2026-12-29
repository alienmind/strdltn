// The AudioWorklet processor that runs one CLAP plugin (songPlugins.ts). Built on its own into dist/clap-worklet.js.
import { ClapHost, type ClapTransport, type ParamChange } from '../../shared/clap/clapHost';

declare class AudioWorkletProcessor {
	readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: unknown): void;
declare const sampleRate: number;

/** `transport` and `off` change how the blocks run; `save` is answered with `saved`. */
export type ToClapWorklet = { type: 'page'; data: Uint8Array } | { type: 'transport'; transport: ClapTransport } | { type: 'load'; state: Uint8Array } | { type: 'save' } | { type: 'off'; off: boolean } | { type: 'destroy' };
export type FromClapWorklet = { type: 'ready'; initial?: Uint8Array } | { type: 'page'; data: Uint8Array } | { type: 'saved'; state?: Uint8Array } | { type: 'changed'; changes: ParamChange[] } | { type: 'broken'; error: string } | { type: 'log'; text: string };

class ClapProcessor extends AudioWorkletProcessor {
	private readonly host: ClapHost;
	private transport: ClapTransport = { playing: false, recording: false, seconds: 0, tempo: 120 };
	private alive = true;
	private broken = false;
	private off = false;

	constructor({ processorOptions: { module } }: { processorOptions: { module: WebAssembly.Module } }) {
		super();
		this.host = new ClapHost(module, {
			send: (message) => {
				this.send({ type: 'page', data: new Uint8Array(message) }, [message]);
				return true;
			},
			log: (text) => this.send({ type: 'log', text }),
		});
		this.host.activate(sampleRate);
		this.port.onmessage = ({ data }: MessageEvent<ToClapWorklet>) => this.guard(() => this.receive(data));
		this.send({ type: 'ready', initial: this.host.saveState() });
	}

	private send(message: FromClapWorklet, transfer: Transferable[] = []): void {
		this.port.postMessage(message, transfer);
	}

	/** A plugin that breaks is left out from then on: the song goes on without it. */
	private guard(run: () => void): void {
		if (this.broken) return;
		try {
			run();
		} catch (error) {
			this.broken = true;
			this.send({ type: 'broken', error: error instanceof Error ? error.message : String(error) });
		}
	}

	private receive(message: ToClapWorklet): void {
		switch (message.type) {
			case 'page':
				return void this.host.receive(message.data);
			case 'transport':
				this.transport = message.transport;
				return;
			case 'load':
				if (!this.host.loadState(message.state)) this.send({ type: 'log', text: 'the state in the song was not taken' });
				return;
			case 'save':
				return this.send({ type: 'saved', state: this.host.saveState() });
			case 'off':
				this.off = message.off;
				return;
			case 'destroy':
				this.alive = false;
				this.host.destroy();
		}
	}

	process([input = []]: Float32Array[][], [output = []]: Float32Array[][]): boolean {
		if (!this.alive) return false;
		this.guard(() => this.run(input, output));
		if (this.broken || this.off) dry(input, output);
		return true;
	}

	private run(input: Float32Array[], output: Float32Array[]): void {
		if (!this.host.process(input, output, this.transport)) throw new Error('the plugin reported an error');
		if (this.transport.playing) this.transport.seconds += (output[0]?.length ?? 0) / sampleRate;
		this.host.idle();
		if (this.host.changed.length) this.send({ type: 'changed', changes: this.host.changed.splice(0) });
	}
}

function dry(input: Float32Array[], output: Float32Array[]): void {
	output.forEach((to, channel) => {
		const from = input[channel] ?? input[0];
		if (from) to.set(from);
		else to.fill(0);
	});
}

registerProcessor('strdltn-clap', ClapProcessor);
