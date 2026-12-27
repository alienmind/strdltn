// The `Range` header of a request for a file, for a server that serves samples to a page (media elements and some
// fetches ask for parts of a file). Only one range is served; a list of ranges gets the whole file.

export interface ByteRange {
	start: number;
	/** Inclusive, as in `Content-Range`. */
	end: number;
}

/**
 * The bytes a `Range` header asks for in a file of `size` bytes. Undefined when the whole file is to be sent (no
 * header, another unit, several ranges, a header we cannot read), `unsatisfiable` for a range outside the file (416).
 */
export function byteRange(header: string | undefined, size: number): ByteRange | 'unsatisfiable' | undefined {
	const match = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
	if (!match) return undefined;
	const [, from = '', to = ''] = match;
	if (!from && !to) return undefined;
	if (!from) {
		// A suffix: the last `to` bytes.
		const length = Number(to);
		if (length === 0) return 'unsatisfiable';
		return { start: Math.max(0, size - length), end: size - 1 };
	}
	const start = Number(from);
	if (start >= size) return 'unsatisfiable';
	const end = to ? Math.min(Number(to), size - 1) : size - 1;
	return end < start ? 'unsatisfiable' : { start, end };
}
