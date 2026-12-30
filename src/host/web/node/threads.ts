// `node:worker_threads` for the two threads of the extension that have a place here: the pictures of the firmwares run
// in a worker of their own, and what the MIDI thread does with the ports is done by the page, since a worker has no Web
// MIDI.
import type { FromMidiWorker, ToMidiWorker } from '../../../extension/midi-worker';
import { EventEmitter } from '../basics';
import { files } from '../files';
import { post } from '../shell';
import { Uri } from '../uri';

type Answer = (value: never) => void;

export const midiHeard = new EventEmitter<FromMidiWorker>();

export class Worker {
	private readonly listeners: { event: string; run: (value: unknown) => void; once: boolean }[] = [];
	private readonly thread: globalThis.Worker | undefined;
	private readonly midi: { dispose(): void } | undefined;

	constructor(path: string, options: { workerData?: unknown } = {}) {
		if (path.endsWith('midi-worker.cjs')) {
			this.midi = midiHeard.event((message) => this.emit('message', message));
			post({ type: 'midi', message: { type: 'listen', port: '' } });
			return;
		}
		if (!path.endsWith('preview-worker.cjs')) throw new Error('this needs the desktop version');
		this.thread = new globalThis.Worker(files.webUri(Uri.file(path.replace(/\.cjs$/, '.js'))).toString());
		this.thread.onmessage = ({ data }) => this.emit('message', data);
		this.thread.onerror = (event) => this.emit('error', new Error(event.message));
		this.thread.postMessage(options.workerData);
	}

	on(event: string, run: Answer): this {
		this.listeners.push({ event, run: run as (value: unknown) => void, once: false });
		return this;
	}

	once(event: string, run: Answer): this {
		this.listeners.push({ event, run: run as (value: unknown) => void, once: true });
		return this;
	}

	postMessage(message: unknown): void {
		if (this.midi) post({ type: 'midi', message: message as ToMidiWorker });
		else this.thread?.postMessage(message);
	}

	async terminate(): Promise<number> {
		this.thread?.terminate();
		this.midi?.dispose();
		return 0;
	}

	private emit(event: string, value: unknown): void {
		for (const listener of [...this.listeners]) {
			if (listener.event !== event) continue;
			if (listener.once) this.listeners.splice(this.listeners.indexOf(listener), 1);
			listener.run(value);
		}
	}
}
