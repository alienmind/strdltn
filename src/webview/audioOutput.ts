// The page's AudioContext, made by us with the output buffer of `strdltn.engine.latency` (src/shared/latency.ts) and
// handed to superdough with `setAudioContext` before anything asks for one, the way the Browser's preview does
// (src/browser/preview.ts). The same in the song's webview and in the engine page.
//
// The context is made once a page. Our modules and superdough's keep nodes on it (orbits, meters, the limiter, the
// firmware worklets), so a new hint is not swapped in under them: it takes effect when the page loads again.
import * as strudelWebaudio from '@strudel/webaudio';
import { type LatencyHint, latencyLabel } from '../shared/latency';

export class AudioOutput {
	private made: { hint: LatencyHint; context: AudioContext } | undefined;
	private wanted: LatencyHint | undefined;

	/** Makes the context with `hint` and gives it to superdough, once. Later calls only note the hint wanted. */
	open(hint: LatencyHint): AudioContext {
		this.wanted = hint;
		if (!this.made) {
			const context = new AudioContext({ latencyHint: hint });
			strudelWebaudio.setAudioContext(context);
			this.made = { hint, context };
		}
		return this.made.context;
	}

	/** The page's context; superdough's when it is asked before the first settings made ours. */
	get context(): AudioContext {
		return this.made?.context ?? strudelWebaudio.getAudioContext();
	}

	/** Whether this page has made its context. */
	get opened(): boolean {
		return !!this.made;
	}

	/** For the reports: the hint in use, and the one wanted when a change waits for the page to load again. */
	label(): string | undefined {
		if (!this.made) return undefined;
		const used = latencyLabel(this.made.hint);
		return this.wanted === undefined || this.wanted === this.made.hint ? used : `${used} (${latencyLabel(this.wanted)} from the next load of this page)`;
	}
}
