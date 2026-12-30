// One CLAP plugin of the master as an AudioNode: its worklet, its state for the song, and the messages of its page.
import type { ClapTransport } from '../../shared/clap/clapHost';
import { fromBase64, toBase64 } from '../../shared/bytesJson';
import { MAX_STATE } from '../../shared/masterChain';
import type { FromClapWorklet, ToClapWorklet } from './worklet';

const WORKLET_URL = new URL('clap-worklet.js', import.meta.url).href;
/** A change is written in the song once the plugin's controls rest this long. */
const SAVE_AFTER_MS = 500;
const READY_MS = 10_000;

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();

function loadWorklet(context: AudioContext): Promise<void> {
	let loading = loaded.get(context);
	if (!loading) {
		loading = context.audioWorklet.addModule(WORKLET_URL);
		loaded.set(context, loading);
		// A load that failed is tried again by the next plugin.
		loading.catch(() => loaded.delete(context));
	}
	return loading;
}

export interface ClapNodeEvents {
	page(data: Uint8Array): void;
	/** The state after a change, in base64; undefined when it is as the plugin starts. */
	state(state: string | undefined): void;
	broken(error: string): void;
	log(text: string): void;
}

export class ClapNode {
	readonly node: AudioWorkletNode;
	private initial: string | undefined;
	/** The state the song has, as far as this plugin knows. */
	private known: string | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;

	private constructor(
		context: AudioContext,
		module: WebAssembly.Module,
		private readonly events: ClapNodeEvents,
	) {
		this.node = new AudioWorkletNode(context, 'strdltn-clap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', processorOptions: { module } });
	}

	/** Loads the plugin at `url`. It is compiled here: compiling on the audio thread would stop the song for that long. */
	static async open(context: AudioContext, url: string, events: ClapNodeEvents): Promise<ClapNode> {
		const response = await fetch(url);
		if (!response.ok) throw new Error(`the plugin's file did not load (${response.status})`);
		const module = await WebAssembly.compile(await response.arrayBuffer());
		await loadWorklet(context);
		const plugin = new ClapNode(context, module, events);
		await plugin.started();
		return plugin;
	}

	private started(): Promise<void> {
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error(`the plugin did not start in ${READY_MS / 1000} s`)), READY_MS);
			this.node.onprocessorerror = () => {
				clearTimeout(timer);
				reject(new Error('the plugin did not start'));
				this.events.broken('the plugin stopped');
			};
			this.node.port.onmessage = ({ data }: MessageEvent<FromClapWorklet>) => {
				if (data.type !== 'ready') return this.receive(data);
				clearTimeout(timer);
				this.initial = data.initial && toBase64(data.initial);
				resolve();
			};
		});
	}

	private receive(message: Exclude<FromClapWorklet, { type: 'ready' }>): void {
		switch (message.type) {
			case 'page':
				return this.events.page(message.data);
			case 'changed':
				return this.saveSoon();
			case 'saved':
				return this.saved(message.state && toBase64(message.state));
			case 'broken':
				return this.events.broken(message.error);
			case 'log':
				return this.events.log(message.text);
		}
	}

	private saveSoon(): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			this.timer = undefined;
			this.post({ type: 'save' });
		}, SAVE_AFTER_MS);
	}

	private saved(bytes: string | undefined): void {
		const state = bytes === this.initial ? undefined : bytes;
		if (state === this.known) return;
		if (state && state.length > MAX_STATE) return this.events.log(`its state is ${Math.round(state.length / 1024)} KB, too large to keep in the song`);
		this.known = state;
		this.events.state(state);
	}

	/** The state the song says. What this plugin wrote there itself, or is about to replace, changes nothing. */
	setState(state: string | undefined): void {
		if (state === this.known || this.timer) return;
		this.known = state;
		const bytes = state ?? this.initial;
		if (bytes) this.post({ type: 'load', state: fromBase64(bytes) });
	}

	post(message: ToClapWorklet): void {
		this.node.port.postMessage(message);
	}

	setTransport(transport: ClapTransport): void {
		this.post({ type: 'transport', transport });
	}

	close(): void {
		clearTimeout(this.timer);
		this.node.disconnect();
		this.post({ type: 'destroy' });
	}
}
