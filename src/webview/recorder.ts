// The recorder of Record, Render and the test hook. It taps superdough's output, so it hears the whole mix.
import * as strudelWebaudio from '@strudel/webaudio';
import { joinFrames, type PcmPart, pcmParts, peakOf, scaleFrames, wavOf } from '../shared/wav';

/** superdough's output node in front of the destination. */
function destinationGain(): AudioNode | undefined {
	const controller = strudelWebaudio.getSuperdoughAudioController() as { output?: { destinationGain?: AudioNode } } | undefined;
	return controller?.output?.destinationGain;
}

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

/** The recorder's calls, for a module that is given one. */
export type Recorder = ReturnType<typeof recorder>;

/**
 * For the test and the promo video (doc/VIDEO.md): records what superdough sends to the
 * speakers, as a 16-bit stereo WAV that a runner pulls through DevTools in base64 chunks.
 * It taps `destinationGain`, the node in front of `ac.destination`, so it hears the whole
 * mix, firmwares included, and nothing else of the machine.
 */
export function recorder() {
	let left: Float32Array[] = [];
	let right: Float32Array[] = [];
	let node: ScriptProcessorNode | undefined;
	let wav: Uint8Array | undefined;
	const CHUNK = 1 << 20;
	return {
		start(): string {
			const ac = strudelWebaudio.getAudioContext();
			const tap = destinationGain();
			if (!tap) return 'no output yet: play first';
			left = [];
			right = [];
			wav = undefined;
			const processor = ac.createScriptProcessor(4096, 2, 2);
			processor.onaudioprocess = (e: AudioProcessingEvent) => {
				left.push(e.inputBuffer.getChannelData(0).slice());
				right.push(e.inputBuffer.getChannelData(1).slice());
			};
			tap.connect(processor);
			// A ScriptProcessorNode runs only when it is connected onward. Its output is silent.
			processor.connect(ac.destination);
			node = processor;
			return `recording at ${ac.sampleRate} Hz`;
		},
		/**
		 * Stops and builds the WAV. `normalize` (the promo video) scales it so its loudest sample sits at -0.4 dB: the
		 * mix can go past full scale, and a 16-bit file would clip. Without it (Record, Render) the take is what was
		 * heard: above full scale it clips, as the speakers did. `from` and `count` keep part of the take, in frames.
		 * Returns the chunks of 1 MB, the peak before any scaling (1 is full scale), and the length in seconds.
		 */
		stop(normalize = true, from = 0, count = Infinity): { chunks: number; peak: number; seconds: number } {
			node?.disconnect();
			node = undefined;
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
			node?.disconnect();
			node = undefined;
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
			if (!wav) return '';
			let s = '';
			const part = wav.subarray(i * CHUNK, (i + 1) * CHUNK);
			for (let j = 0; j < part.length; j += 0x8000) s += String.fromCharCode(...part.subarray(j, j + 0x8000));
			return btoa(s);
		},
	};
}
