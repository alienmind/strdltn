// Bytes in JSON, for the engine page's channel (src/engine/control.ts, src/extension/engineServer.ts): a webview's
// postMessage carries a Uint8Array as it is, a POST body and an event stream carry text, and `JSON.stringify` turns a
// Uint8Array into an object with one key per byte, about 10 characters a byte. Base64 is 1.33.

/** What a Uint8Array becomes on the wire. */
export interface WireBytes {
	$bytes: string;
}

const CHUNK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
	let text = '';
	for (let i = 0; i < bytes.length; i += CHUNK) text += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
	return btoa(text);
}

export function fromBase64(text: string): Uint8Array {
	const raw = atob(text);
	const bytes = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return bytes;
}

/** The replacer for `JSON.stringify`: every Uint8Array goes as `{ $bytes: <base64> }`. */
export function bytesReplacer(_key: string, value: unknown): unknown {
	return value instanceof Uint8Array ? ({ $bytes: toBase64(value) } satisfies WireBytes) : value;
}

/** Bytes as `bytesReplacer` wrote them; undefined for anything else, also for base64 that does not decode. */
export function readBytes(value: unknown): Uint8Array | undefined {
	if (!value || typeof value !== 'object' || typeof (value as WireBytes).$bytes !== 'string') return undefined;
	try {
		return fromBase64((value as WireBytes).$bytes);
	} catch {
		// atob throws on a character outside base64: that is not bytes, which the caller hears as undefined.
		return undefined;
	}
}

/** A record of named files as `bytesReplacer` wrote it; the entries that are not bytes are left out. */
export function readByteRecord(value: unknown): Record<string, Uint8Array> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
	const files: Record<string, Uint8Array> = {};
	for (const [name, item] of Object.entries(value)) {
		const bytes = readBytes(item);
		if (bytes) files[name] = bytes;
	}
	return files;
}
