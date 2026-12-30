import { disk, type Disposable, home, type Log, type Place, Signal } from '#host';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { FM1_EMU_WASM_URL } from '../shared/firmware';
import { listed } from './workspace';

/**
 * A picture to make for a Library firmware row.
 * When `imageUrl` is provided, a lightweight remote thumbnail (~2-7 KB) is fetched directly without
 * downloading the full firmware binary. If that fails (e.g. a VIBE-only native synth) and `bytes`
 * is provided, the host falls back to running the VIBE `.wasm` briefly in `preview-worker.cjs`.
 */
export interface PreviewJob {
	itemId: string;
	key: string;
	imageUrl?: string;
	bytes?: () => Promise<Uint8Array>;
}

/** A firmware that runs longer than this for its picture is stopped, and gets none. */
const TIMEOUT_MS = 20000;
/** Two worker threads at a time: each takes a core while it runs. */
const WORKER_PARALLEL = 2;
/** Lightweight thumbnail image fetches (~2-7 KB each) can run much faster in parallel. */
const IMAGE_PARALLEL = 8;

const IMAGE_EXTS = ['.webp', '.png', '.jpg'] as const;

export const previewKey = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * The pictures of the firmwares in the Library: fast pre-loaded screen thumbnails from The Firmware Hub
 * or vendor pages (cached in `firmware/pictures/<key>.<ext>`), with an automatic worker-thread fallback
 * (`preview-worker.ts`) for local or VIBE-only `.wasm` firmwares. The hub's downloadable firmware files
 * are kept in `firmware/files/` so the screen popup, previews, and installs share one download.
 */
/** How often new pictures reach the views while they are being made. */
const PUBLISH_EVERY_MS = 2000;

export class FirmwarePreviews implements Disposable {
	readonly root: Place;
	private readonly images = new Map<string, Place>();
	private readonly imageQueue: PreviewJob[] = [];
	private readonly workerQueue: PreviewJob[] = [];
	private readonly queued = new Set<string>();
	/** Multiple catalog rows can share one thumbnail key (e.g. SHRUB .fwsc and SHRUB Hardware MIDI). */
	private readonly keyItems = new Map<string, Set<string>>();
	private imageRunning = 0;
	private workerRunning = 0;
	private readonly downloads = new Map<string, Promise<Place>>();
	private readonly changed = new Signal<void>();
	readonly onDidChange = this.changed.on;
	private timer?: ReturnType<typeof setTimeout>;
	/** Pictures made and failed in this session. For the integration test. */
	readonly made: string[] = [];
	readonly failed: string[] = [];

	constructor(
		private readonly output: Log,
		private readonly userAgent: string,
	) {
		this.root = home.kept.at('firmware');
	}

	/** The picture of each item that has one, by item id. */
	all(): Record<string, Place> {
		return Object.fromEntries(this.images);
	}

	/** Finds cached pictures and fetches/renders missing ones in the background. */
	async want(jobs: PreviewJob[]): Promise<void> {
		let found = false;
		for (const job of jobs) {
			let set = this.keyItems.get(job.key);
			if (!set) {
				set = new Set();
				this.keyItems.set(job.key, set);
			}
			set.add(job.itemId);

			const cached = await this.existingPicture(job.key);
			if (cached) {
				if (this.images.get(job.itemId)?.toString() !== cached.toString()) {
					this.images.set(job.itemId, cached);
					found = true;
				}
				continue;
			}
			if (this.queued.has(job.key) || (await disk.facts(this.picture(job.key, '.none')))) continue;
			if (!job.imageUrl && !job.bytes) continue;
			this.queued.add(job.key);
			if (job.imageUrl) this.imageQueue.push(job);
			else this.workerQueue.push(job);
		}
		if (found) this.changed.fire();
		this.pumpImages();
		this.pumpWorkers();
	}

	/**
	 * A firmware of the hub, as a local file: downloaded once into global storage. The hub sends no CORS header, so the
	 * host downloads, never a webview. The `?v=` stamp of the address is part of the name, so a new version is a new file.
	 */
	hubFile(url: string): Promise<Place> {
		let run = this.downloads.get(url);
		if (!run) {
			run = this.download(url).finally(() => this.downloads.delete(url));
			this.downloads.set(url, run);
		}
		return run;
	}

	/**
	 * Downloads and caches MIT `fm1-emu`'s `fm1_web.wasm` on demand into global storage so `.fwsc` firmwares can be
	 * previewed and played inside VS Code without bundling a 3.4 MB binary in the `.vsix`.
	 */
	emuWasmFile(): Promise<Place> {
		return this.hubFile(FM1_EMU_WASM_URL);
	}

	private async download(url: string): Promise<Place> {
		const ext = /\.fwsc(\?|$)/i.test(url) ? 'fwsc' : 'wasm';
		const file = this.root.at('files', `${previewKey(url)}.${ext}`);
		if (await disk.facts(file)) return file;
		const response = await fetch(url, { headers: { 'User-Agent': this.userAgent } });
		if (!response.ok) throw new Error(`${response.status} for ${url}`);
		const bytes = new Uint8Array(await response.arrayBuffer());
		await disk.makeFolder(this.root.at('files'));
		await disk.write(file, bytes);
		this.output.line(`[firmware] ${url}: downloaded, ${Math.round(bytes.length / 1024)} KB`);
		return file;
	}

	private picture(key: string, ending = '.png'): Place {
		return this.root.at('pictures', `${key}${ending}`);
	}

	private async existingPicture(key: string): Promise<Place | undefined> {
		for (const ext of IMAGE_EXTS) {
			const uri = this.picture(key, ext);
			if (await disk.facts(uri)) return uri;
		}
		return undefined;
	}

	private publish(key: string, file: Place): void {
		const ids = this.keyItems.get(key);
		if (ids) {
			for (const id of ids) {
				this.images.set(id, file);
				this.made.push(id);
			}
		}
		// At most one change every 2 s: each one makes the Browser post its whole list (2000 rows) to its page, and the
		// pictures of a first start come for minutes, one every few hundred ms (measured: VS Code's main process at 25-40
		// percent of a core on 2 cores while they came).
		this.timer ??= setTimeout(() => {
			this.timer = undefined;
			this.changed.fire();
		}, PUBLISH_EVERY_MS);
	}

	private pumpImages(): void {
		while (this.imageRunning < IMAGE_PARALLEL && this.imageQueue.length) {
			const job = this.imageQueue.shift()!;
			this.imageRunning++;
			void this.fetchThumb(job).finally(() => {
				this.imageRunning--;
				this.pumpImages();
			});
		}
	}

	private pumpWorkers(): void {
		while (this.workerRunning < WORKER_PARALLEL && this.workerQueue.length) {
			const job = this.workerQueue.shift()!;
			this.workerRunning++;
			void this.makeFromWasm(job).finally(() => {
				this.workerRunning--;
				this.queued.delete(job.key);
				this.pumpWorkers();
			});
		}
	}

	private async fetchThumb(job: PreviewJob): Promise<void> {
		if (!job.imageUrl) {
			this.queued.delete(job.key);
			return;
		}
		try {
			const response = await fetch(job.imageUrl, { headers: { 'User-Agent': this.userAgent } });
			const ctype = (response.headers.get('content-type') ?? '').toLowerCase();
			if (response.ok && ctype.startsWith('image/')) {
				const bytes = new Uint8Array(await response.arrayBuffer());
				if (bytes.length > 0) {
					const ext = ctype.includes('webp') ? '.webp' : ctype.includes('jpeg') || ctype.includes('jpg') ? '.jpg' : '.png';
					const dest = this.picture(job.key, ext);
					await disk.makeFolder(this.root.at('pictures'));
					await disk.write(dest, bytes);
					this.publish(job.key, dest);
					this.queued.delete(job.key);
					return;
				}
			}
			// No remote thumbnail (404 / non-image): fall back to WASM worker if this job has a .wasm source.
			if (job.bytes) {
				this.workerQueue.push(job);
				this.pumpWorkers();
				return;
			}
			if (response.status === 404) {
				await disk.makeFolder(this.root.at('pictures'));
				await disk.write(this.picture(job.key, '.none'), `404 ${job.imageUrl}\n`);
			}
			this.queued.delete(job.key);
		} catch {
			// Transient network failure: do not write .none so it retries next time, or fall back to local bytes if present.
			if (job.bytes) {
				this.workerQueue.push(job);
				this.pumpWorkers();
				return;
			}
			this.queued.delete(job.key);
		}
	}

	private async makeFromWasm(job: PreviewJob): Promise<void> {
		if (!job.bytes) return;
		await disk.makeFolder(this.root.at('pictures'));
		try {
			const png = await this.run(await job.bytes());
			const dest = this.picture(job.key, '.png');
			await disk.write(dest, png);
			this.publish(job.key, dest);
		} catch (error) {
			const reason = (error as Error).message;
			this.failed.push(`${job.itemId}: ${reason}`);
			this.output.line(`[firmware] no picture of ${job.itemId.slice('firmware:'.length)}: ${reason}`);
			// A download that failed is tried again next time; a firmware that cannot draw is not.
			if (!/^\d{3} for |fetch failed/.test(reason)) await disk.write(this.picture(job.key, '.none'), `${reason}\n`);
		}
	}

	private run(bytes: Uint8Array): Promise<Uint8Array> {
		return new Promise((resolve, reject) => {
			const worker = new Worker(join(home.tool.disk, 'dist', 'preview-worker.cjs'), { workerData: bytes });
			const timer = setTimeout(() => {
				void worker.terminate();
				reject(new Error(`no picture after ${TIMEOUT_MS / 1000} s`));
			}, TIMEOUT_MS);
			worker.once('message', (message: { png?: Uint8Array; error?: string }) => {
				clearTimeout(timer);
				void worker.terminate();
				if (message.png) resolve(new Uint8Array(message.png));
				else reject(new Error(message.error ?? 'no picture'));
			});
			worker.once('error', (error) => {
				clearTimeout(timer);
				reject(error);
			});
		});
	}

	/** The parts of the global firmware cache that `clear` empties: downloads, pictures, the fm1-live runner, flash files. */
	static readonly CACHE_PARTS = ['files', 'pictures', 'native', 'flash'];

	/** How much the global firmware cache holds: files and bytes, over CACHE_PARTS. */
	async usage(): Promise<{ files: number; bytes: number }> {
		const total = { files: 0, bytes: 0 };
		const walk = async (folder: Place): Promise<void> => {
			for (const { name, folder: isFolder } of await listed(folder)) {
				const uri = folder.at(name);
				if (isFolder) await walk(uri);
				else {
					// Not in the sum: that would read it before the wait.
					const size = (await disk.facts(uri).catch(() => undefined))?.size ?? 0;
					total.files++;
					total.bytes += size;
				}
			}
		};
		for (const part of FirmwarePreviews.CACHE_PARTS) await walk(this.root.at(part));
		return total;
	}

	/**
	 * Empties the global firmware cache: the hub downloads, the pictures, the fm1-live runner and the flash files. The
	 * hub's lists (`repos/`) stay, so FM-1 Synths still lists the firmwares offline; everything else comes again when it
	 * is needed. A part that cannot go (the runner while fm1-live runs, on Windows) is named in `kept`.
	 */
	async clear(): Promise<{ kept: string[] }> {
		const kept: string[] = [];
		for (const part of FirmwarePreviews.CACHE_PARTS) {
			const uri = this.root.at(part);
			if (!(await disk.facts(uri))) continue;
			try {
				await disk.remove(uri);
			} catch (error) {
				kept.push(`${part} (${(error as Error).message})`);
			}
		}
		this.images.clear();
		this.queued.clear();
		this.keyItems.clear();
		this.downloads.clear();
		this.changed.fire();
		return { kept };
	}

	dispose(): void {
		clearTimeout(this.timer);
		this.changed.dispose();
	}
}
