// The browser as a machine, and its two threads: the pictures of the firmwares run in a worker of their own, and what the
// MIDI thread does with the ports is done by the page, since a worker has no Web MIDI.
import type { FromMidiWorker, ToMidiWorker } from '../../desktop/midi-worker';
import type { Machine, Thread, Threads } from '../model/machine';
import { Signal } from '../model/signal';
import { files } from './files';
import { here, home } from './project';
import { post } from './shell';

export const machine: Machine = {
	system: 'web',
	arch: 'web',
	release: '',
	name: 'Web',
	get cpu() {
		return { model: 'unknown', threads: navigator.hardwareConcurrency || 1 };
	},
	versions: {},
	program: '',
	userHome: here('/'),
	variable: () => undefined,
};

/** What the page's MIDI ports sent. */
export const midiHeard = new Signal<FromMidiWorker>();

function midiThread(): Thread {
	const heard = new Signal<unknown>();
	const ended = new Signal<number>();
	const listening = midiHeard.on((message) => heard.fire(message));
	post({ type: 'midi', message: { type: 'listen', port: '' } });
	return {
		post: (message) => post({ type: 'midi', message: message as ToMidiWorker }),
		onMessage: heard.on,
		onFail: new Signal<Error>().on,
		onEnd: ended.on,
		end: async () => {
			listening.dispose();
			ended.fire(0);
		},
	};
}

function pictureThread(data: unknown): Thread {
	const worker = new Worker(files.address(home.tool.at('dist', 'preview-worker.js').path));
	const heard = new Signal<unknown>();
	const failed = new Signal<Error>();
	const ended = new Signal<number>();
	worker.onmessage = (event) => heard.fire(event.data);
	worker.onerror = (event) => failed.fire(new Error(event.message));
	worker.postMessage(data);
	return {
		post: (message) => worker.postMessage(message),
		onMessage: heard.on,
		onFail: failed.on,
		onEnd: ended.on,
		end: async () => {
			worker.terminate();
			ended.fire(0);
		},
	};
}

export const threads: Threads = {
	start(name, { data } = {}) {
		if (name === 'midi-worker') return midiThread();
		if (name === 'preview-worker') return pictureThread(data);
		throw new Error('this needs the desktop version');
	},
};
