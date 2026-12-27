// A sample file fetched and decoded once per page, for the pages that draw or play it: the Library's preview and
// waveform, the Rack's Sampler card.

const buffers = new Map<string, Promise<AudioBuffer>>();

/** The decoded sample at `url`, fetched once; `context` decodes it (its rate is the buffer's). A failure is forgotten so a later call tries again. */
export function decodeSample(url: string, context: BaseAudioContext): Promise<AudioBuffer> {
	let buffer = buffers.get(url);
	if (!buffer) {
		buffer = fetch(url)
			.then((response) => {
				if (!response.ok) throw new Error(`${response.status} for ${url}`);
				return response.arrayBuffer();
			})
			.then((bytes) => context.decodeAudioData(bytes));
		buffers.set(url, buffer);
		// The caller gets the error; the cache only drops the entry.
		buffer.catch(() => buffers.delete(url));
	}
	return buffer;
}
