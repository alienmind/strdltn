// The rendering side of render-ahead (src/webview/renderAhead.ts): one OfflineAudioContext that renders the song a
// segment at a time and hands its output to the page's AudioContext, which plays it.
//
// One context for the whole stretch, suspended at the end of each segment and resumed when the next segment's notes
// are in: an offline context renders everything that is in it from the moment it is made (a worklet node runs from its
// creation, which made upstream's whole-song offline render grow with the square of its length, drawer "Rendering a
// song offline"), so notes go in only a segment ahead. And the graph runs on across segments: the orbits' rooms, delays
// and ducking carry over a segment line as they do live, so a splice is only where one block of samples follows
// another, with nothing to join. A capture worklet at superdough's output posts the samples in blocks to the page,
// which plays each block with an AudioBufferSourceNode at its exact frame on the page's clock.
//
// Chromium renders an OfflineAudioContext on a thread of its own, not on the real-time audio thread: the real-time
// thread only plays the blocks.
import * as strudelWebaudio from '@strudel/webaudio';

/** Frames a capture block holds: about 85 ms at 48 kHz, about 12 messages a second of song. */
const BLOCK = 4096;
/** Frames of one render quantum: a suspend lands on a multiple of it. */
const QUANTUM = 128;

const CAPTURE_WORKLET = `
class StrdltnCapture extends AudioWorkletProcessor {
	constructor() { super(); this.fresh(); }
	fresh() { this.left = new Float32Array(${BLOCK}); this.right = new Float32Array(${BLOCK}); this.filled = 0; this.first = 0; }
	process(inputs) {
		const input = inputs[0] || [];
		const l = input[0];
		const r = input[1] || l;
		if (this.filled === 0) this.first = currentFrame;
		if (l) { this.left.set(l, this.filled); this.right.set(r, this.filled); }
		this.filled += 128;
		if (this.filled >= ${BLOCK}) {
			this.port.postMessage({ frame: this.first, left: this.left, right: this.right }, [this.left.buffer, this.right.buffer]);
			this.fresh();
		}
		return true;
	}
}
registerProcessor('strdltn-capture', StrdltnCapture);
`;

/** superdough's audio controller: the class of the page's one makes the offline one. */
interface Controller {
	output: { destinationGain: AudioNode };
}

export interface Block {
	/** The block's first frame on the offline context's timeline. */
	frame: number;
	left: Float32Array<ArrayBuffer>;
	right: Float32Array<ArrayBuffer>;
}

export class OfflineStream {
	readonly context: OfflineAudioContext;
	readonly controller: Controller;
	private started = false;
	private capture: AudioWorkletNode | undefined;
	/** Wall milliseconds each segment's rendering took. */
	readonly renderMs: number[] = [];

	private constructor(context: OfflineAudioContext, controller: Controller) {
		this.context = context;
		this.controller = controller;
	}

	/**
	 * A context of `seconds` at the page's rate, with superdough's worklets and the capture in it. Chromium allocates the
	 * render target for the whole length at once (2 channels of float: 384 kB a second at 48 kHz), so the length is the
	 * memory it costs.
	 */
	static async open(live: AudioContext, seconds: number, onBlock: (block: Block) => void): Promise<OfflineStream> {
		const context = new OfflineAudioContext({ numberOfChannels: 2, length: Math.ceil(seconds * live.sampleRate), sampleRate: live.sampleRate });
		const liveController = strudelWebaudio.getSuperdoughAudioController() as object;
		const Make = liveController.constructor as new (context: BaseAudioContext) => Controller;
		const controller = new Make(context);
		// superdough loads its worklets into the context it holds when asked: it is given ours for that one call.
		strudelWebaudio.setAudioContext(context);
		let loading: Promise<unknown>;
		try {
			loading = strudelWebaudio.loadWorklets();
		} finally {
			strudelWebaudio.setAudioContext(live);
		}
		const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'text/javascript' }));
		try {
			await Promise.all([loading, context.audioWorklet.addModule(url)]);
		} finally {
			URL.revokeObjectURL(url);
		}
		const stream = new OfflineStream(context, controller);
		stream.capture = new AudioWorkletNode(context, 'strdltn-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
		stream.capture.port.onmessage = (event: MessageEvent<Block>) => onBlock(event.data);
		controller.output.destinationGain.connect(stream.capture);
		// A worklet node is rendered only when the graph pulls it: its silent output goes to the destination.
		stream.capture.connect(context.destination);
		return stream;
	}

	/** Seconds of the context's timeline that fit in it. */
	get length(): number {
		return this.context.length / this.context.sampleRate;
	}

	/**
	 * Renders up to `seconds` (rounded down to a render quantum) and resolves when the context stopped there. The notes of
	 * the stretch must be in before. Down, not up: superdough drops a note whose time is before the context's time, and the
	 * next segment's first note is at `seconds` (rounded up, every downbeat was dropped: 26 notes in 8 bars).
	 */
	async renderTo(seconds: number): Promise<void> {
		const rate = this.context.sampleRate;
		const frames = Math.min(this.context.length - QUANTUM, Math.floor((seconds * rate) / QUANTUM) * QUANTUM);
		const at = frames / rate;
		if (at <= this.context.currentTime) return;
		const begun = performance.now();
		const reached = this.context.suspend(at);
		if (!this.started) {
			this.started = true;
			// The promise of the whole render resolves at the end of the context's length, which a stream rarely reaches.
			this.context.startRendering().catch((error: unknown) => console.warn(`[strdltn] render-ahead: ${String(error)}`));
		} else await this.context.resume();
		await reached;
		this.renderMs.push(performance.now() - begun);
	}

	/** Lets go of the context: it stays suspended where it is and is collected. */
	close(): void {
		this.capture?.port.close();
		this.capture?.disconnect();
	}
}
