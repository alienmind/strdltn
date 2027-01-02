// The files of a zip, read one at a time from a file on disk: a sample pack is often larger than the memory a page should
// take, and only its list stands at the end. fflate unpacks the data; its own reader wants the whole zip at once.
import { inflateSync } from 'fflate';

/** Something that gives its bytes in pieces: a `Blob`, by `blobBytes`. */
export interface Bytes {
	size: number;
	read(from: number, to: number): Promise<Uint8Array<ArrayBuffer>>;
}

export const blobBytes = (blob: Blob): Bytes => ({ size: blob.size, read: async (from, to) => new Uint8Array(await blob.slice(from, to).arrayBuffer()) });

export interface ZipEntry {
	path: string;
	size: number;
	packed: number;
	method: number;
	/** Where its local header starts. */
	at: number;
}

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const END_SIZE = 22;
/** The end record may have a comment of this many bytes after it. */
const MAX_COMMENT = 0xffff;
const CENTRAL_SIZE = 46;
const LOCAL_SIZE = 30;
const STORED = 0;
const DEFLATED = 8;
/** In these fields of a zip over 4 GB, or with over 65535 files, the number is elsewhere. */
const ELSEWHERE = 0xffffffff;

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

async function directory(zip: Bytes): Promise<Uint8Array> {
	const from = Math.max(0, zip.size - END_SIZE - MAX_COMMENT);
	const tail = viewOf(await zip.read(from, zip.size));
	let at = tail.byteLength - END_SIZE;
	while (at >= 0 && tail.getUint32(at, true) !== END) at--;
	if (at < 0) throw new Error('it is not a zip file');
	const size = tail.getUint32(at + 12, true);
	const start = tail.getUint32(at + 16, true);
	if (start === ELSEWHERE || tail.getUint16(at + 10, true) === 0xffff) throw new Error('the zip is too large to read: unpack it, and import the folder');
	if (start + size > zip.size) throw new Error('the zip is damaged');
	return zip.read(start, start + size);
}

/** What is in the zip, without the folders. */
export async function zipEntries(zip: Bytes): Promise<ZipEntry[]> {
	const list = await directory(zip);
	const view = viewOf(list);
	const entries: ZipEntry[] = [];
	for (let at = 0; at + CENTRAL_SIZE <= list.length && view.getUint32(at, true) === CENTRAL; ) {
		const nameEnd = at + CENTRAL_SIZE + view.getUint16(at + 28, true);
		const path = new TextDecoder().decode(list.subarray(at + CENTRAL_SIZE, nameEnd)).replaceAll('\\', '/');
		const secret = (view.getUint16(at + 8, true) & 1) !== 0;
		if (secret) throw new Error('the zip has a password: unpack it, and import the folder');
		if (!path.endsWith('/')) entries.push({ path, method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), at: view.getUint32(at + 42, true) });
		at = nameEnd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
	}
	return entries;
}

/** One file. What unpacks to another size than the zip says is refused, so a small zip cannot fill the memory. */
export async function readZipEntry(zip: Bytes, { path, at, packed, size, method }: ZipEntry): Promise<Uint8Array<ArrayBuffer>> {
	const head = viewOf(await zip.read(at, at + LOCAL_SIZE));
	if (head.byteLength < LOCAL_SIZE || head.getUint32(0, true) !== LOCAL) throw new Error(`${path} in the zip is damaged`);
	const start = at + LOCAL_SIZE + head.getUint16(26, true) + head.getUint16(28, true);
	const data = await zip.read(start, start + packed);
	if (method !== STORED && method !== DEFLATED) throw new Error(`${path} is packed in a way that cannot be read: unpack the zip, and import the folder`);
	const bytes = method === STORED ? data : inflateSync(data, { out: new Uint8Array(size) });
	if (bytes.length !== size) throw new Error(`${path} in the zip is damaged`);
	return bytes as Uint8Array<ArrayBuffer>;
}
