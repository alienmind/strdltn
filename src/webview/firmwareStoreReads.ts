// The files a VIBE firmware stored in an earlier session, asked of the host (`firmwareStoreRead`) when it starts.
import type { FromWebview, ToWebview } from '../shared/protocol';

/** Without an answer by then (no workspace folder), a firmware starts with no files. */
const ANSWER_MS = 3000;

export class FirmwareStoreReads {
	private readonly waiters = new Map<number, (files: Record<string, Uint8Array>) => void>();
	private asks = 0;

	constructor(private readonly post: (message: FromWebview) => void) {}

	/** The files `firmware` stored before, by name. */
	read(firmware: string): Promise<Record<string, Uint8Array>> {
		const id = ++this.asks;
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.waiters.delete(id);
				resolve({});
			}, ANSWER_MS);
			this.waiters.set(id, (files) => {
				clearTimeout(timer);
				this.waiters.delete(id);
				resolve(files);
			});
			this.post({ type: 'firmwareStoreRead', id, firmware });
		});
	}

	/** Takes the host's answer. False when the message is something else. */
	message(message: ToWebview): boolean {
		if (message.type !== 'firmwareStoreFiles') return false;
		this.waiters.get(message.id)?.(message.files);
		return true;
	}
}
