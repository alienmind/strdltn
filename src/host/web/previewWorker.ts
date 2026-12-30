// Starts the thread of the firmwares' pictures (src/extension/preview-worker.ts) in a browser: the bytes of the firmware
// come as its first message.
import { giveData } from './node/thread';

addEventListener(
	'message',
	(event) => {
		giveData(event.data);
		void import('../../extension/preview-worker');
	},
	{ once: true },
);
