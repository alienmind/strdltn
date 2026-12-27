// A minimal reader of tar archives (ustar, with GNU long names and pax `path` records), enough for an npm
// tarball after gunzip. Only regular files are returned; links, folders and devices are skipped, so nothing
// read from an archive can point outside the folder it is written to.

const BLOCK = 512;

function text(bytes: Uint8Array, from: number, length: number): string {
	let end = from;
	while (end < from + length && bytes[end] !== 0) end++;
	return new TextDecoder().decode(bytes.subarray(from, end));
}

function octal(bytes: Uint8Array, from: number, length: number): number {
	const value = text(bytes, from, length).trim();
	return value ? parseInt(value, 8) : 0;
}

/** The `path` of a pax extended header (`<length> path=<value>\n` records). */
function paxPath(data: Uint8Array): string | undefined {
	const records = new TextDecoder().decode(data);
	const match = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(records);
	return match?.[1];
}

/** Every regular file of a tar archive, by its path inside the archive. Throws on a cut archive. */
export function readTar(bytes: Uint8Array): Map<string, Uint8Array> {
	const files = new Map<string, Uint8Array>();
	let offset = 0;
	let longName: string | undefined;
	while (offset + BLOCK <= bytes.length) {
		const header = bytes.subarray(offset, offset + BLOCK);
		if (header.every((b) => b === 0)) break;
		const size = octal(header, 124, 12);
		const type = String.fromCharCode(header[156] || 0x30);
		const start = offset + BLOCK;
		if (start + size > bytes.length) throw new Error('the tar archive is cut short');
		const data = bytes.subarray(start, start + size);
		offset = start + Math.ceil(size / BLOCK) * BLOCK;
		if (type === 'L') {
			longName = text(data, 0, data.length);
			continue;
		}
		if (type === 'x') {
			longName = paxPath(data) ?? longName;
			continue;
		}
		const prefix = text(header, 345, 155);
		const name = longName ?? (prefix ? `${prefix}/${text(header, 0, 100)}` : text(header, 0, 100));
		longName = undefined;
		if (type === '0' || type === '7') files.set(name, data.slice());
	}
	return files;
}
