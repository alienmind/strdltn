// The worker's side of the line to the page: what is posted goes out in order, and a question comes back as a promise.
import type { FromShell, Question, ToShell } from './protocol';

interface WorkerScope {
	postMessage(message: unknown, transfer?: Transferable[]): void;
	addEventListener(type: 'message', listener: (event: MessageEvent<FromShell>) => void): void;
}

const scope = globalThis as unknown as WorkerScope;

export const post = (message: ToShell): void => scope.postMessage(message);

export function onShell(listener: (message: FromShell) => void): void {
	scope.addEventListener('message', (event) => listener(event.data));
}

const waiting = new Map<number, (value: unknown) => void>();
let asked = 0;

/** Undefined when the user leaves the question. */
export function ask(question: Question): Promise<unknown> {
	return new Promise((resolve) => {
		waiting.set(++asked, resolve);
		post({ type: 'ask', id: asked, question });
	});
}

export function answered(id: number, value: unknown): void {
	waiting.get(id)?.(value);
	waiting.delete(id);
}
