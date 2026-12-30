// Binary messages in a stream of bytes between a plugin's page in the browser and the extension host: the length as 32
// bits, little endian, then the bytes. A length of 0 is a sign of its own (src/extension/plugins/pageServer.ts).

export function frame(message: Uint8Array): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(4 + message.length);
	new DataView(out.buffer).setUint32(0, message.length, true);
	out.set(message, 4);
	return out;
}

/** Puts the messages of a stream back together from parts of any size. */
export class Unframer {
	private rest = new Uint8Array(0);
	private readonly max: number;

	/** `max`: a longer message is an error of the other side, and throws. */
	constructor(max: number) {
		this.max = max;
	}

	/** The whole messages that `part` completes, each a copy. */
	push(part: Uint8Array): Uint8Array<ArrayBuffer>[] {
		const all = new Uint8Array(this.rest.length + part.length);
		all.set(this.rest);
		all.set(part, this.rest.length);
		const view = new DataView(all.buffer);
		const messages: Uint8Array<ArrayBuffer>[] = [];
		let at = 0;
		while (all.length - at >= 4) {
			const length = view.getUint32(at, true);
			if (length > this.max) throw new Error(`a message of ${length} bytes`);
			if (all.length - at - 4 < length) break;
			messages.push(all.slice(at + 4, at + 4 + length));
			at += 4 + length;
		}
		this.rest = all.slice(at);
		return messages;
	}
}
