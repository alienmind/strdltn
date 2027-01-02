// The AudioWorklet processor behind Record, Render and the test hook (recorder.ts). Built on its own into
// dist/recorder-worklet.js. It runs on the audio thread, so it has every sample whatever the page is doing.

declare class AudioWorkletProcessor {
	readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: unknown): void;
/** The frame of the context at which the quantum of this call starts. */
declare const currentFrame: number;

/** Frames sent at a time: 85 ms at 48 kHz, 32 quanta. */
const BLOCK = 4096;

export interface RecorderBlock {
	/** The frame of the context its first sample is at. */
	frame: number;
	left: Float32Array<ArrayBuffer>;
	right: Float32Array<ArrayBuffer>;
}

class RecorderProcessor extends AudioWorkletProcessor {
	private left = new Float32Array(BLOCK);
	private right = new Float32Array(BLOCK);
	private filled = 0;
	private frame = 0;
	private on = true;

	constructor() {
		super();
		// Any message ends it.
		this.port.onmessage = () => {
			this.on = false;
		};
	}

	process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
		const [left, right] = inputs[0] ?? [];
		if (!this.filled) this.frame = currentFrame;
		// No input while nothing plays: that is silence of the same length, or the take would be shorter than the song.
		if (left) {
			this.left.set(left, this.filled);
			this.right.set(right ?? left, this.filled);
		} else {
			const quantum = outputs[0]?.[0]?.length ?? 128;
			this.left.fill(0, this.filled, this.filled + quantum);
			this.right.fill(0, this.filled, this.filled + quantum);
		}
		this.filled += left?.length ?? outputs[0]?.[0]?.length ?? 128;
		if (this.filled >= BLOCK) this.send();
		return this.on;
	}

	private send(): void {
		const block: RecorderBlock = { frame: this.frame, left: this.left, right: this.right };
		this.port.postMessage(block, [this.left.buffer, this.right.buffer]);
		this.left = new Float32Array(BLOCK);
		this.right = new Float32Array(BLOCK);
		this.filled = 0;
	}
}

registerProcessor('strdltn-recorder', RecorderProcessor);
