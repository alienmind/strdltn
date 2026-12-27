// What the Browser's previews load once and keep: VIBE FM firmware modules (a .wasm, or the .wasm in a .zip) and the
// binaries of FM-1 (its emulator and a firmware package), by URL. A load that fails is forgotten, so the next preview
// tries again.
import { unzipSync } from 'fflate';

/** Fetches `url` as bytes, or throws with the status. */
async function bytesOf(url: string): Promise<ArrayBuffer> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`${response.status} for ${url}`);
	return response.arrayBuffer();
}

/** A compiled VIBE FM firmware from its bytes: a plain .wasm, or the first .wasm (not .aot.wasm) of a .zip. */
function compileFirmware(buffer: ArrayBuffer, url: string): Promise<WebAssembly.Module> {
	const bytes = new Uint8Array(buffer);
	const magic = String.fromCharCode(...bytes.subarray(0, 4));
	if (magic === '\0asm') return WebAssembly.compile(bytes);
	if (!magic.startsWith('PK')) throw new Error(`not a VIBE FM .wasm or .zip: ${url}`);
	const files = unzipSync(bytes, { filter: (f) => f.name.endsWith('.wasm') && !f.name.endsWith('.aot.wasm') });
	const name = Object.keys(files).sort()[0];
	if (!name) throw new Error(`no .wasm in ${url}`);
	return WebAssembly.compile(files[name] as Uint8Array<ArrayBuffer>);
}

export class PreviewAssets {
	private readonly modules = new Map<string, Promise<WebAssembly.Module>>();
	private readonly binaries = new Map<string, Promise<ArrayBuffer>>();

	/** The firmware module of `url`, compiled once. */
	firmware(url: string): Promise<WebAssembly.Module> {
		return this.once(this.modules, url, async () => compileFirmware(await bytesOf(url), url));
	}

	/** The bytes of `url`, fetched once. A caller that hands them to a worklet passes a copy. */
	binary(url: string): Promise<ArrayBuffer> {
		return this.once(this.binaries, url, () => bytesOf(url));
	}

	private once<T>(cache: Map<string, Promise<T>>, url: string, load: () => Promise<T>): Promise<T> {
		let pending = cache.get(url);
		if (!pending) {
			pending = load().catch((error: unknown) => {
				cache.delete(url);
				throw error;
			});
			cache.set(url, pending);
		}
		return pending;
	}
}
