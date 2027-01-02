// SHA-256 in one call, the same on every host: the browser's own answers with a promise.
const K = new Uint32Array(64);
const START = new Uint32Array(8);
let primes = 0;
for (let n = 2; primes < 64; n++) {
	if (Array.from({ length: Math.floor(Math.sqrt(n)) - 1 }, (_, i) => i + 2).some((d) => n % d === 0)) continue;
	const fraction = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0;
	if (primes < 8) START[primes] = fraction(Math.sqrt(n));
	K[primes++] = fraction(Math.cbrt(n));
}

const rotate = (x: number, by: number) => (x >>> by) | (x << (32 - by));

function block(state: Uint32Array, w: Uint32Array): void {
	for (let i = 16; i < 64; i++) {
		const [a, b] = [w[i - 15]!, w[i - 2]!];
		w[i] = w[i - 16]! + (rotate(a, 7) ^ rotate(a, 18) ^ (a >>> 3)) + w[i - 7]! + (rotate(b, 17) ^ rotate(b, 19) ^ (b >>> 10));
	}
	let [a, b, c, d, e, f, g, h] = state as unknown as [number, number, number, number, number, number, number, number];
	for (let i = 0; i < 64; i++) {
		const one = (h + (rotate(e, 6) ^ rotate(e, 11) ^ rotate(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) >>> 0;
		const two = ((rotate(a, 2) ^ rotate(a, 13) ^ rotate(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
		[h, g, f, e, d, c, b, a] = [g, f, e, (d + one) >>> 0, c, b, a, (one + two) >>> 0];
	}
	[a, b, c, d, e, f, g, h].forEach((value, i) => (state[i] = state[i]! + value));
}

export function sha256(bytes: Uint8Array): Uint8Array {
	const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
	padded.set(bytes);
	padded[bytes.length] = 0x80;
	const view = new DataView(padded.buffer);
	view.setUint32(padded.length - 8, Math.floor(bytes.length / 2 ** 29));
	view.setUint32(padded.length - 4, (bytes.length << 3) >>> 0);
	const state = START.slice();
	const w = new Uint32Array(64);
	for (let at = 0; at < padded.length; at += 64) {
		for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
		block(state, w);
	}
	const out = new DataView(new ArrayBuffer(32));
	state.forEach((value, i) => out.setUint32(i * 4, value));
	return new Uint8Array(out.buffer);
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** In hex, as catalogs write it. A text counts as UTF-8. */
export const sha256Hex = (data: string | Uint8Array): string => hex(sha256(typeof data === 'string' ? new TextEncoder().encode(data) : data));

/** The same for many or large files: by the platform, which is some ten times faster. A page that came over plain http has no such thing. */
export async function digestHex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
	const subtle = (globalThis.crypto as Partial<Crypto> | undefined)?.subtle;
	return subtle ? hex(new Uint8Array(await subtle.digest('SHA-256', bytes))) : sha256Hex(bytes);
}
