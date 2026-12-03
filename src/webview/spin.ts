// The host looks for the renderer process of this page by its CPU time (src/extension/enginePriority.ts): asked to,
// the page keeps a Worker busy for `ms`. A Worker runs in the page's renderer process, so the process's CPU time grows,
// while the main thread, where the scheduler of the song runs, stays free: a busy main thread would drop notes.
import type { ToWebview } from '../shared/protocol';

const SOURCE = 'onmessage = (event) => { const end = performance.now() + event.data; while (performance.now() < end) {} };';

export class Spinner {
	private worker: Worker | undefined;

	/** Handles `spin`; false for any other message. */
	message(message: ToWebview): boolean {
		if (message.type !== 'spin') return false;
		this.worker ??= new Worker(URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' })));
		this.worker.postMessage(Math.min(message.ms, 1000));
		return true;
	}
}
