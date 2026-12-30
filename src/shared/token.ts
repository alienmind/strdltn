import { toBase64 } from './bytesJson.ts';

/** A secret for an address on this computer: 32 letters, digits, `-` and `_`. */
export const newToken = (): string => toBase64(crypto.getRandomValues(new Uint8Array(24))).replace(/\+/g, '-').replace(/\//g, '_');
