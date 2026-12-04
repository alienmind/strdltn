// The audio probe in the song's page: runs a measurement when the host asks (`strdltn: Measure audio`) and sends the
// result back. The measuring itself is src/webview/audioProbe.ts.
import type { FromWebview, ToWebview } from '../shared/protocol';
import { AudioProbe, type ProbeScheduler } from './audioProbe';
import { output } from './editorSettings';

export class AudioProbePage {
	private readonly probe: AudioProbe;

	constructor(
		scheduler: () => ProbeScheduler | undefined,
		context: () => AudioContext,
		private readonly post: (message: FromWebview) => void,
		mode?: () => string,
	) {
		// The tempo only counts without a scheduler, which the page always has once a song was evaluated.
		this.probe = new AudioProbe({ scheduler, context, cps: 0.5, latencyHint: () => output.label(), mode });
	}

	/** Takes the probe's messages. False when the message is something else. */
	message(message: ToWebview): boolean {
		if (message.type === 'measureAudioStop') {
			this.probe.stop();
			return true;
		}
		if (message.type !== 'measureAudio') return false;
		const { id, bars } = message;
		this.probe.measure(bars).then(
			(measurement) => this.post({ type: 'audioMeasured', id, measurement }),
			(error: unknown) => this.post({ type: 'audioMeasured', id, error: String((error as Error)?.message ?? error) }),
		);
		return true;
	}
}
