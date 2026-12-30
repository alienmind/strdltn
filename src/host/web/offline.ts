// Fetches sounds for a time without a network. They go where the service worker puts those that were heard
// (src/web/app/worker.ts), so a song finds them in the same way.
import { SOUND_CACHE, stamped } from '../../shared/offlineSounds';
import { notices } from './notices';

/** At once, as a browser does for one server. */
const LANES = 6;

const megabytes = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0)} MB`;

export async function keepOffline(urls: readonly string[], label: string): Promise<void> {
	const cache = await caches.open(SOUND_CACHE);
	const kept = new Set((await cache.keys()).map(({ url }) => url));
	const missing = urls.filter((url) => !kept.has(new URL(url).href));
	if (!missing.length) return void notices.hint(urls.length ? `${label}: ready without a network.` : `${label}: no sounds from the network.`, 6000);
	let bytes = 0;
	let failed = 0;
	const next = [...missing];
	const stopped = await notices.during({ title: `Keeping the sounds of ${label}`, cancellable: true }, async (task) => {
		const lane = async () => {
			for (let url = next.shift(); url && !task.cancelled; url = next.shift()) {
				try {
					const response = await fetch(url);
					if (!response.ok) throw new Error(String(response.status));
					bytes += (await response.clone().blob()).size;
					await cache.put(url, stamped(response));
				} catch {
					// Counted, and said at the end: the others are still worth having.
					failed++;
				}
				task.report(`${missing.length - next.length} of ${missing.length}, ${megabytes(bytes)}`);
			}
		};
		await Promise.all(Array.from({ length: LANES }, lane));
		return task.cancelled;
	});
	if (failed) return void notices.warn(`${failed} of ${missing.length} sounds of ${label} could not be kept. Try again with a better network.`);
	notices.hint(stopped ? `Stopped. What was fetched stays: ${megabytes(bytes)}.` : `${label}: ready without a network (${megabytes(bytes)}).`, 8000);
}
