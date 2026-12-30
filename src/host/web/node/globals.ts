// The globals of Node the extension's code reads: `Buffer` as a way to base64 and hex, `process` as an unknown computer.
const encodings: Record<string, (bytes: Uint8Array) => string> = {
	hex: (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(''),
	base64: (bytes) => {
		let text = '';
		for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
		return btoa(text);
	},
	base64url: (bytes) => encodings.base64!(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
	utf8: (bytes) => new TextDecoder().decode(bytes),
};

export class Buffer extends Uint8Array<ArrayBuffer> {
	/** `encoding` is a text's. Typed as wide as the array's own `from`, which it stands for. */
	static override from(data: string | ArrayLike<unknown> | ArrayBuffer | Iterable<unknown>, encoding: unknown = 'utf8'): Buffer {
		const bytes = typeof data !== 'string' ? new Uint8Array(data as ArrayLike<number>) : encoding === 'base64' ? Uint8Array.from(atob(data), (char) => char.charCodeAt(0)) : new TextEncoder().encode(data);
		const buffer = Buffer.ofSize(bytes.length);
		buffer.set(bytes);
		return buffer;
	}

	private static ofSize(size: number): Buffer {
		return new Buffer(new ArrayBuffer(size));
	}

	static concat(parts: readonly Uint8Array[]): Buffer {
		const buffer = Buffer.ofSize(parts.reduce((sum, part) => sum + part.length, 0));
		let at = 0;
		for (const part of parts) {
			buffer.set(part, at);
			at += part.length;
		}
		return buffer;
	}

	override toString(encoding = 'utf8'): string {
		const encode = encodings[encoding];
		if (!encode) throw new Error(`no ${encoding} in the web editor`);
		return encode(this);
	}
}

export const process = { platform: 'web', arch: 'web', env: {} as Record<string, string | undefined>, versions: {}, pid: 0, ppid: 0, execPath: '' };
export const setImmediate = (run: () => void) => setTimeout(run, 0);
