import { sha256 } from '../sha256';
import { Buffer } from './globals';

/** `createHash` of `node:crypto`, for the one kind the extension asks for. */
export function createHash(algorithm: string) {
	if (algorithm !== 'sha256') throw new Error(`no ${algorithm} in the web editor`);
	const parts: Uint8Array[] = [];
	const hash = {
		update(data: string | Uint8Array) {
			parts.push(typeof data === 'string' ? new TextEncoder().encode(data) : data);
			return hash;
		},
		digest: (encoding: 'hex' | 'base64') => Buffer.from(sha256(Buffer.concat(parts))).toString(encoding),
	};
	return hash;
}

export const randomBytes = (length: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(length)));
