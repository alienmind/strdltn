// A whole song in the part of an address behind the `#`, in the two forms strudel.cc uses. The server never sees that
// part. `#~` is base64url of the text compressed with zlib, the form strudel.cc writes now. The older one is `#` and
// URL-encoded base64 of the text, `code2hash` in @strudel/core. We write the first and read both.
//
// A link comes from anybody, so what it unpacks to has a limit: a few kilobytes can hold gigabytes of zeros.
import { Unzlib, zlibSync } from 'fflate';

export const STRUDEL_CC = 'https://strudel.cc/';
/** Far above any song: a long one has some 20000 characters. */
export const MAX_SONG_BYTES = 2_000_000;
const MAX_LINK_LENGTH = 4_000_000;
const CHUNK = 16_384;

function toBase64(bytes: Uint8Array): string {
	let binary = '';
	// One call with every byte as an argument overflows the stack on a long song.
	for (let at = 0; at < bytes.length; at += CHUNK) binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
	return btoa(binary);
}

const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

function inflate(bytes: Uint8Array): Uint8Array {
	const parts: Uint8Array[] = [];
	let size = 0;
	let ended = false;
	const stream = new Unzlib((part, final) => {
		size += part.length;
		if (size > MAX_SONG_BYTES) throw new Error('the song in the link is too long');
		parts.push(part);
		ended = final;
	});
	// In pieces, so that the limit stops it before everything is unpacked.
	for (let at = 0; at < bytes.length; at += CHUNK) stream.push(bytes.subarray(at, at + CHUNK), at + CHUNK >= bytes.length);
	if (!ended) throw new Error('the link is cut off');
	const all = new Uint8Array(size);
	let at = 0;
	for (const part of parts) {
		all.set(part, at);
		at += part.length;
	}
	return all;
}

/** The address of `song` on the page at `base`: ours, or strudel.cc. */
export function songLink(song: string, base: string): string {
	const packed = toBase64(zlibSync(new TextEncoder().encode(song), { level: 9 }));
	return `${base.replace(/#.*$/s, '')}#~${packed.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

/** The song in a link or in the part behind its `#`. Undefined without a song in it; throws when the song is damaged. */
export function songFromLink(link: string): string | undefined {
	const at = link.indexOf('#');
	const hash = at < 0 ? '' : link.slice(at + 1).trim();
	if (!hash) return undefined;
	if (hash.length > MAX_LINK_LENGTH) throw new Error('the link is too long');
	const packed = hash.startsWith('~');
	let bytes: Uint8Array;
	try {
		bytes = packed ? fromBase64(hash.slice(1).replaceAll('-', '+').replaceAll('_', '/')) : fromBase64(decodeURIComponent(hash));
	} catch {
		throw new Error('the link holds no song');
	}
	if (packed) bytes = inflate(bytes);
	if (bytes.length > MAX_SONG_BYTES) throw new Error('the song in the link is too long');
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		throw new Error('the link holds no song');
	}
}
