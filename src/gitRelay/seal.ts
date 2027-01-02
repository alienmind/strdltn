// Encrypts what the relay keeps in a cookie, so that the browser that carries it can neither read nor change it. AES-GCM, with
// what it is for as a part of the proof: a sealed form cannot be used as a session.

const encoder = new TextEncoder();
const NONCE = 12;

export type Purpose = 'session' | 'signIn' | 'form';

const toText = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const toBytes = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));

export const randomText = (bytes = 32): string => toText(crypto.getRandomValues(new Uint8Array(bytes)));

export async function sha256Text(text: string): Promise<string> {
	return toText(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))));
}

export class Seal {
	private readonly key: Promise<CryptoKey>;

	/** `secret`: 32 random bytes as base64. */
	constructor(secret: string) {
		const bytes = toBytes(secret.trim().replace(/=+$/, ''));
		if (bytes.length !== 32) throw new Error('SESSION_KEY is not 32 bytes of base64');
		this.key = crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
	}

	async close(purpose: Purpose, value: unknown): Promise<string> {
		const iv = crypto.getRandomValues(new Uint8Array(NONCE));
		const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(purpose) }, await this.key, encoder.encode(JSON.stringify(value)));
		return toText(new Uint8Array([...iv, ...new Uint8Array(sealed)]));
	}

	/** Undefined for anything that was not sealed here for this purpose. */
	async open(purpose: Purpose, text: string | undefined): Promise<unknown> {
		if (!text) return undefined;
		try {
			const bytes = toBytes(text);
			const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, NONCE), additionalData: encoder.encode(purpose) }, await this.key, bytes.subarray(NONCE));
			return JSON.parse(new TextDecoder().decode(plain));
		} catch {
			// Made up, cut off, or sealed with another key: all the same as none.
			return undefined;
		}
	}
}
