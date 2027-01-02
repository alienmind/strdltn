// An input of the computer (a microphone, a sound card) opened for a take. The samples come from the recorder's worklet:
// it runs in the audio context that plays the song, so each block has its frame on the clock the notes are scheduled
// with. A MediaRecorder has no such clock, and packs the sound with a codec that adds silence in front.
//
// The browser asks the user before it gives an input, so this is called from a click or a tap only. A webview of VS
// Code is refused.
import { type InputProblem, type SoundInput, TakeBlocks } from '../shared/inputTake';
import { reportedDelay } from '../shared/takeCut';
import { recorderNode, recorderWorklet } from './recorderNode';

/** Gives the sound of an input, as `getUserMedia` does. */
export type AskForInput = (constraints: MediaStreamConstraints) => Promise<MediaStream>;

/** What makes speech clear in a call (echoes and noise taken out, one level) spoils a voice or a guitar for a song. */
const AS_IT_IS: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

function problemOf(error: unknown): InputProblem {
	const name = error instanceof Error || error instanceof DOMException ? error.name : '';
	const message = error instanceof Error || error instanceof DOMException ? error.message : String(error);
	if (name === 'NotAllowedError' || name === 'SecurityError') return { problem: 'refused', message };
	return { problem: name === 'NotFoundError' || name === 'OverconstrainedError' ? 'none' : 'failed', message };
}

/** Opens input `deviceId`, or the one the system uses. `gone`: it was pulled out, or the user took the permission back. */
export async function openSoundInput(
	context: AudioContext,
	{ deviceId, gone, ask = (constraints) => navigator.mediaDevices.getUserMedia(constraints) }: { deviceId?: string; gone?: () => void; ask?: AskForInput } = {},
): Promise<SoundInput | InputProblem> {
	let stream: MediaStream | undefined;
	try {
		await recorderWorklet(() => context).ready();
		stream = await ask({ audio: { ...AS_IT_IS, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
		return inputOf(context, stream, gone);
	} catch (error) {
		// An input that cannot be used is not left open.
		for (const track of stream?.getTracks() ?? []) track.stop();
		return problemOf(error);
	}
}

function inputOf(context: AudioContext, stream: MediaStream, gone: (() => void) | undefined): SoundInput {
	const [track] = stream.getAudioTracks();
	if (!track) throw new DOMException('the input has no sound', 'NotFoundError');
	const source = context.createMediaStreamSource(stream);
	const running = new Set<() => void>();
	const close = (): void => {
		for (const stop of [...running]) stop();
		for (const one of stream.getTracks()) one.stop();
		source.disconnect();
	};
	// Not sent for `close`: a page that stops a track is not told of it.
	track.addEventListener('ended', () => {
		close();
		gone?.();
	});
	return {
		name: track.label,
		delay: () => {
			// `latency` is in the specification and in Chromium, and not in the types.
			const { latency } = track.getSettings() as MediaTrackSettings & { latency?: number };
			return reportedDelay(context.baseLatency, context.outputLatency, latency);
		},
		record: (heard) => {
			const blocks = new TakeBlocks(context.sampleRate, heard);
			const node = recorderNode(context, source, (block) => blocks.add(block));
			const stop = (): void => {
				if (!running.delete(stop)) return;
				node.port.postMessage('end');
				node.port.onmessage = null;
				source.disconnect(node);
				node.disconnect();
				blocks.finish();
			};
			running.add(stop);
			return {
				soFar: () => blocks.sound,
				end: async (time) => {
					const sound = await blocks.until(time);
					stop();
					return sound;
				},
				drop: stop,
			};
		},
		close,
	};
}
