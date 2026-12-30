// The thread of a firmware's picture (src/extension/firmwarePicture.ts) in a browser: the bytes come as its first message.
import { firmwarePicture } from '../../extension/firmwarePicture';

const answer = (message: { png?: Uint8Array; error?: string }) => (globalThis as unknown as { postMessage(message: unknown): void }).postMessage(message);
addEventListener(
	'message',
	({ data }) =>
		void firmwarePicture(data as Uint8Array).then(
			(png) => answer({ png }),
			(error: Error) => answer({ error: error.message }),
		),
	{ once: true },
);
