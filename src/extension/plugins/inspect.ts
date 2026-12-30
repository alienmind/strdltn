// What a plugin's file holds: who the plugin is and its page. Read in a thread of its own (inspect-worker.ts).
import { Worker } from 'node:worker_threads';
import type { ClapDescriptor } from '../../shared/clap/clapHost';
import { isPluginId } from '../../shared/masterChain';

export interface InspectedPlugin {
	descriptor: ClapDescriptor;
	page?: Uint8Array;
}

const TIMEOUT_MS = 10_000;
const MEMORY_MB = 256;
const WASM = [0, 0x61, 0x73, 0x6d];

export async function inspectPlugin(workerFile: string, bytes: Uint8Array): Promise<InspectedPlugin> {
	if (!WASM.every((byte, i) => bytes[i] === byte)) throw new Error('it is not a WebAssembly file (.wasm)');
	const worker = new Worker(workerFile, { workerData: bytes, resourceLimits: { maxOldGenerationSizeMb: MEMORY_MB } });
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const answer = await new Promise<unknown>((resolve, reject) => {
			timer = setTimeout(() => reject(new Error(`the plugin gave no answer in ${TIMEOUT_MS / 1000} s`)), TIMEOUT_MS);
			worker.once('message', resolve);
			worker.once('error', reject);
			worker.once('exit', () => reject(new Error('the plugin ended the thread that read it')));
		});
		return read(answer);
	} finally {
		clearTimeout(timer);
		void worker.terminate();
	}
}

function read(answer: unknown): InspectedPlugin {
	const { descriptor, page, error } = answer as Partial<InspectedPlugin> & { error?: string };
	if (error !== undefined || !descriptor) throw new Error(error ?? 'the plugin gave no answer');
	if (!isPluginId(descriptor.id)) throw new Error(`its id is not one: ${JSON.stringify(descriptor.id.slice(0, 80))}`);
	return { descriptor: { ...descriptor, name: descriptor.name || descriptor.id }, ...(page?.length ? { page } : {}) };
}
