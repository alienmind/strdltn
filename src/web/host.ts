// The page's side of the line to the worker with the extension's host code (src/host/web/protocol.ts).
import type { FromShell, ToShell } from '../host/web/protocol';

type Of<T extends ToShell['type']> = Extract<ToShell, { type: T }>;
type Listener = (message: ToShell) => void;

export class Host {
	private readonly listeners = new Map<ToShell['type'], Listener[]>();
	private readonly worker = new Worker(new URL('worker.js', document.baseURI));
	private readonly waiting = new Map<number, (value: unknown) => void>();
	private asked = 0;

	constructor(broken: (message: string) => void) {
		this.worker.addEventListener('message', ({ data }: MessageEvent<ToShell>) => {
			for (const listener of this.listeners.get(data.type) ?? []) listener(data);
		});
		this.worker.addEventListener('error', (event) => broken(event.message || 'the worker did not load'));
		this.on('result', ({ id, value }) => {
			this.waiting.get(id)?.(value);
			this.waiting.delete(id);
		});
	}

	on<T extends ToShell['type']>(type: T, listener: (message: Of<T>) => void): void {
		const all = this.listeners.get(type) ?? [];
		all.push(listener as Listener);
		this.listeners.set(type, all);
	}

	post(message: FromShell): void {
		this.worker.postMessage(message);
	}

	run(command: string, ...args: unknown[]): void {
		this.post({ type: 'command', command, args });
	}

	/** Runs a command and gives back its answer. */
	ask(command: string, ...args: unknown[]): Promise<unknown> {
		return new Promise((resolve) => {
			this.waiting.set(++this.asked, resolve);
			this.post({ type: 'command', command, args, id: this.asked });
		});
	}
}
