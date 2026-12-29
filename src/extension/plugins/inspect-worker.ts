// The thread that reads what a plugin's file holds: it runs the plugin's own code, which may loop for ever or take all the
// memory it gets, so it is not run in the extension host. Started by inspect.ts, which ends it after a time.
import { parentPort, workerData } from 'node:worker_threads';
import { ClapHost } from '../../shared/clap/clapHost';

try {
	const host = new ClapHost(new WebAssembly.Module(workerData as Uint8Array<ArrayBuffer>));
	parentPort?.postMessage({ descriptor: host.descriptor, page: host.page() });
} catch (error) {
	parentPort?.postMessage({ error: error instanceof Error ? error.message : String(error) });
}
