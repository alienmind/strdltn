// What git makes of the bytes of a file: its name, and whether it is text.

const encoder = new TextEncoder();
/** git looks for a zero in the first 8000 bytes, and nowhere else. */
const LOOKED_AT = 8000;
const LFS = 'version https://git-lfs.github.com/spec/';

/** The name git gives a file with these bytes. */
export async function blobHash(bytes: Uint8Array): Promise<string> {
	const head = encoder.encode(`blob ${bytes.length}\0`);
	const all = new Uint8Array(head.length + bytes.length);
	all.set(head);
	all.set(bytes, head.length);
	const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
	return [...hash].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The text of a file, or undefined for one that is not text. */
export function textOf(bytes: Uint8Array): string | undefined {
	if (bytes.subarray(0, LOOKED_AT).includes(0)) return undefined;
	try {
		return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
	} catch {
		// Not UTF-8, so not text for us: that is the answer.
		return undefined;
	}
}

/** A file that git keeps elsewhere (Git LFS): the repository only has this note of it. */
export const isLfsNote = (bytes: Uint8Array): boolean => bytes.length < 1024 && !!textOf(bytes)?.startsWith(LFS);
