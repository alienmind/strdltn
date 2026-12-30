// The thread of a firmware's picture (src/extension/firmwarePicture.ts).
import { parentPort, workerData } from 'node:worker_threads';
import { firmwarePicture } from '../extension/firmwarePicture';

firmwarePicture(workerData as Uint8Array).then(
	(png) => parentPort!.postMessage({ png }),
	(error: Error) => parentPort!.postMessage({ error: error.message }),
);
