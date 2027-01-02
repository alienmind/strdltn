// Takes of a microphone in the engine page: the song's webview's own (src/webview/audioTakes.ts) on the page's engine.
// VS Code gives its webviews no microphone, and asks the user for a page in its integrated browser.
import * as strudelWebaudio from '@strudel/webaudio';
import type { FromPage } from '../shared/engineRelay';
import { takeParts } from '../shared/takeParts';
import { AudioTakes, type AudioTakesDeps, type TakeScheduler } from '../webview/audioTakes';
import { masterTap } from '../webview/masterTap';

export type MicrophoneScheduler = TakeScheduler;

export interface PageMicrophoneDeps extends Pick<AudioTakesDeps, 'scheduler' | 'sections'> {
	play(): Promise<unknown>;
	post(message: FromPage): Promise<unknown>;
	warn(message: string): void;
}

export function pageMicrophone({ scheduler, sections, play, post, warn }: PageMicrophoneDeps): AudioTakes {
	// One after the other: each message is a request of its own, and the host must not hear of the end before the file.
	let last: Promise<unknown> = Promise.resolve();
	const send = (message: FromPage) => void (last = last.then(() => post(message)));
	return new AudioTakes({
		context: () => strudelWebaudio.getAudioContext(),
		scheduler,
		sections,
		play: async () => void (await play()),
		// The page sounds: the host asks for a take once it plays.
		withAudio: async (action) => void (await action()),
		output: masterTap,
		post: (take) => {
			if (take.do !== 'taken') return send({ type: 'take', take });
			for (const part of takeParts(take)) send({ type: 'takePart', part });
		},
		log: (level, message) => (level === 'warn' ? warn(message) : console.info(message)),
	});
}
