// Runs one firmware for a moment, without sound, for a PNG of its display: the picture on a row of the Library's FM-1
// Synths. In a thread of its own (src/desktop/preview-worker.ts, src/host/web/previewWorker.ts), because a firmware is
// somebody else's code: one that loops for ever or eats memory must not stop the host. FirmwarePreviews ends a thread
// that takes too long.
import { unzipSync } from 'fflate';
import { VIBE_SCREEN, VibeCore } from '../webview/vibe/core';
import { rgb565ToPng } from './png';

const RATE = 48000;
const BLOCK = 128;
/** How long the firmware runs before the picture: past most splash screens. Measured with OBERVAVE: its first frame that is not blank comes at 64 ms. */
const SECONDS = 1.5;

function wasmOf(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
	const magic = String.fromCharCode(...bytes.subarray(0, 4));
	if (magic === '\0asm') return bytes as Uint8Array<ArrayBuffer>;
	if (magic.startsWith('PK')) {
		const files = unzipSync(bytes, { filter: (f) => f.name.endsWith('.wasm') && !f.name.endsWith('.aot.wasm') });
		const name = Object.keys(files).sort()[0];
		if (name) return files[name] as Uint8Array<ArrayBuffer>;
	}
	throw new Error('no .wasm in the file');
}

/** A frame of one colour only is a screen not drawn yet. */
const flat = (px: Uint16Array) => px.every((v) => v === px[0]);

export async function firmwarePicture(bytes: Uint8Array): Promise<Uint8Array> {
	const module = await WebAssembly.compile(wasmOf(bytes));
	const core = new VibeCore(module, RATE);
	const left = new Float32Array(BLOCK);
	const right = new Float32Array(BLOCK);
	let best: Uint16Array | undefined;
	const blocks = Math.round((SECONDS * RATE) / BLOCK);
	for (let i = 1; i <= blocks; i++) {
		core.render(left, right);
		if (i % 37 !== 0 && i !== blocks) continue;
		const px = core.draw();
		if (!px) throw new Error('this firmware draws no display');
		if (!flat(px)) best = px;
	}
	if (!best) throw new Error('the display stayed empty');
	return rgb565ToPng(best, VIBE_SCREEN.w, VIBE_SCREEN.h);
}
