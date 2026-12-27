// The recorder of Record, Render and the test hook. It taps superdough's output, so it hears the whole mix.
import * as strudelWebaudio from '@strudel/webaudio';
import type { RecorderBlock } from './recorderWorklet';
import { joinFrames, type PcmPart, pcmParts, peakOf, scaleFrames, wavOf } from '../shared/wav';

const WORKLET_URL = new URL('recorder-worklet.js', import.meta.url).href;

/** superdough's output node in front of the destination. */
function destinationGain(): AudioNode | undefined {
	const controller = strudelWebaudio.getSuperdoughAudioController() as { output?: { destinationGain?: AudioNode } } | undefined;
	return controller?.output?.destinationGain;
}

/** Bytes of a WAV handed to a runner at a time. */
const CHUNK = 1 << 20;

/** A take kept as recorded: its length in frames, and its samples a part at a time. */
export interface FinishedTake {
	rate: number;
	frames: number;
	parts(partFrames: number): Generator<PcmPart>;
}

function finishedTake(left: Float32Array[], right: Float32Array[], from: number, count: number): FinishedTake {
	const total = left.reduce((n, b) => n + b.length, 0);
	const frames = Math.max(0, Math.min(count, total - from));
	return { rate: strudelWebaudio.getAudioContext().sampleRate, frames, parts: (partFrames) => pcmParts(left, right, from, count, partFrames) };
}

/** The recorder's worklet, loaded once into each AudioContext the page has. */
function recorderWorklet() {
	let loaded: BaseAudioContext | undefined;
	let loading: Promise<void> | undefined;
	const load = async (): Promise<void> => {
		const ac: AudioContext = strudelWebaudio.getAudioContext();
		await ac.audioWorklet.addModule(WORKLET_URL);
		loaded = ac;
	};
	return {
		isIn: (ac: BaseAudioContext): boolean => loaded === ac,
		ready(): Promise<void> {
			if (loaded === strudelWebaudio.getAudioContext()) return Promise.resolve();
			loading ??= load().finally(() => {
				loading = undefined;
			});
			return loading;
		},
	};
}

/** A node that hears `tap` and hands on its sound a block at a time. */
function recorderNode(ac: AudioContext, tap: AudioNode, take: (block: RecorderBlock) => void): AudioWorkletNode {
	const node = new AudioWorkletNode(ac, 'strdltn-recorder', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
	node.port.onmessage = ({ data }: MessageEvent<RecorderBlock>) => take(data);
	tap.connect(node);
	// Connected onward so the graph runs it. Its output is silent.
	node.connect(ac.destination);
	return node;
}

function base64Of(bytes: Uint8Array): string {
	let s = '';
	for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return btoa(s);
}

/** The recorder's calls, for a module that is given one. */
export type Recorder = ReturnType<typeof recorder>;

/**
 * For the test and the promo video (doc/VIDEO.md): records what superdough sends to the
 * speakers, as a 16-bit stereo WAV that a runner pulls through DevTools in base64 chunks.
 * It taps `destinationGain`, the node in front of `ac.destination`, so it hears the whole
 * mix, firmwares included, and nothing else of the machine.
 *
 * On the audio thread (recorderWorklet.ts): a ScriptProcessorNode skips a quantum or two between its blocks when the
 * page is busy. Measured with a ramp on a loaded PC: 21 gaps of 3 to 5 ms in 16 s.
 */
export function recorder() {
	let left: Float32Array[] = [];
	let right: Float32Array[] = [];
	let node: AudioWorkletNode | undefined;
	let wav: Uint8Array | undefined;
	const worklet = recorderWorklet();
	const end = (): void => {
		node?.port.postMessage('end');
		node?.disconnect();
		if (node) node.port.onmessage = null;
		node = undefined;
	};
	return {
		/** Loads the worklet: awaited before `start`, which needs it at once. */
		ready: worklet.ready,
		start(): string {
			const ac = strudelWebaudio.getAudioContext();
			if (!worklet.isIn(ac)) {
				void worklet.ready().catch((error) => console.warn('[recorder]', error));
				return 'the recorder is loading';
			}
			const tap = destinationGain();
			if (!tap) return 'no output yet: play first';
			left = [];
			right = [];
			wav = undefined;
			node = recorderNode(ac, tap, (block) => {
				left.push(block.left);
				right.push(block.right);
			});
			return `recording at ${ac.sampleRate} Hz`;
		},
		/**
		 * Stops and builds the WAV. `normalize` (the promo video) scales it so its loudest sample sits at -0.4 dB: the
		 * mix can go past full scale, and a 16-bit file would clip. Without it (Record, Render) the take is what was
		 * heard: above full scale it clips, as the speakers did. `from` and `count` keep part of the take, in frames.
		 * Returns the chunks of 1 MB, the peak before any scaling (1 is full scale), and the length in seconds.
		 */
		stop(normalize = true, from = 0, count = Infinity): { chunks: number; peak: number; seconds: number } {
			end();
			const rate = strudelWebaudio.getAudioContext().sampleRate;
			const l = joinFrames(left, from, count);
			const r = joinFrames(right, from, count);
			left = [];
			right = [];
			const peak = peakOf([l, r]);
			scaleFrames([l, r], normalize && peak > 0 ? 0.95 / peak : 1);
			wav = wavOf(l, r, rate);
			return { chunks: Math.ceil(wav.length / CHUNK), peak, seconds: l.length / rate };
		},
		/**
		 * Stops and keeps the take as recorded, for a reader that sends it a part at a time (the engine page): frames
		 * `from` to `from + count` as 16-bit samples, read from the blocks where they are, so the end of a take of
		 * minutes costs no long task.
		 */
		finish(from = 0, count = Infinity): FinishedTake {
			end();
			const take = finishedTake(left, right, from, count);
			left = [];
			right = [];
			return take;
		},
		/** Frames recorded so far. */
		frames: () => left.reduce((n, b) => n + b.length, 0),
		/** The WAV the last stop built. */
		bytes(): Uint8Array | undefined {
			return wav;
		},
		recording: () => !!node,
		chunk(i: number): string {
			return wav ? base64Of(wav.subarray(i * CHUNK, (i + 1) * CHUNK)) : '';
		},
	};
}
