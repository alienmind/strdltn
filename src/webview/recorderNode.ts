// The recorder's AudioWorklet (recorderWorklet.ts) as a node behind another one: behind the master for Record and Render
// (recorder.ts), behind an input of the computer for a take (soundInput.ts).
import type { RecorderBlock } from './recorderWorklet';

const WORKLET_URL = new URL('recorder-worklet.js', import.meta.url).href;

/** The recorder's worklet, loaded once into each AudioContext that `context` gives. */
export function recorderWorklet(context: () => AudioContext) {
	let loaded: BaseAudioContext | undefined;
	let loading: Promise<void> | undefined;
	const load = async (): Promise<void> => {
		const ac = context();
		await ac.audioWorklet.addModule(WORKLET_URL);
		loaded = ac;
	};
	return {
		isIn: (ac: BaseAudioContext): boolean => loaded === ac,
		ready(): Promise<void> {
			if (loaded === context()) return Promise.resolve();
			loading ??= load().finally(() => {
				loading = undefined;
			});
			return loading;
		},
	};
}

/** A node that hears `tap` and hands on its sound a block at a time. */
export function recorderNode(ac: AudioContext, tap: AudioNode, take: (block: RecorderBlock) => void): AudioWorkletNode {
	const node = new AudioWorkletNode(ac, 'strdltn-recorder', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
	node.port.onmessage = ({ data }: MessageEvent<RecorderBlock>) => take(data);
	tap.connect(node);
	// Connected onward so the graph runs it. Its output is silent.
	node.connect(ac.destination);
	return node;
}
