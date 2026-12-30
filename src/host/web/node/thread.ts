// `node:worker_threads` as a thread itself sees it.
export let workerData: unknown;
export function giveData(data: unknown): void {
	workerData = data;
}
export const parentPort = { postMessage: (message: unknown) => (globalThis as unknown as { postMessage(message: unknown): void }).postMessage(message) };
