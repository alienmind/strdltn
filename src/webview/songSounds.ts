// The sounds a song can use, the same in the song's webview and in the engine page (src/engine/): the default packs of
// strudel.cc, the workspace's samples folder, the remote packs the song names (from the extension host's cache when
// it has them), and `samples()` as the song sees it.
import * as strudelWebaudio from '@strudel/webaudio';
import { githubBase, hasOwnBases, isRemote, mapFolder, packFiles, type PackInfo } from '../shared/packs';
import type { SampleMap } from '../shared/protocol';

type Log = (level: 'info' | 'warn', message: string) => void;
/** The cached folder of a remote base when the host has every file of it; it downloads the rest for next time. */
type CachedFolder = (base: string, files: string[]) => Promise<string | undefined>;

/** The first play waits this long at most for the default packs, so that a page without network still starts. */
const DEFAULT_SOUNDS_WAIT_MS = 6000;

export class SongSounds {
	/** The packs the extension host has in its cache: name in the song -> sample map and folder URL. */
	private readonly cachedPacks = new Map<string, { map: Record<string, unknown>; base: string }>();
	/** What was already registered, so that a repeated message does not load a pack again. */
	private readonly registeredPacks = new Set<string>();

	constructor(
		private readonly log: Log,
		private readonly cachedFolder: CachedFolder,
	) {}

	/**
	 * The sounds strudel.cc loads by default. The list is the one upstream publishes in `@strudel/repl` (prebake.mjs,
	 * 1.3.0), with the tags the website adds so that drum machines can be shown as their own group. A pack that fails to
	 * load is reported and skipped: the rest still works. One run on a slow network lost every pack and played without
	 * "bd" until the window was closed, so each pack gets three tries, and a try that hangs is given up after 15 s.
	 */
	async loadDefaultSounds(): Promise<void> {
		const doughSamples = 'https://raw.githubusercontent.com/felixroos/dough-samples/main';
		const todepond = 'https://raw.githubusercontent.com/todepond/samples/main';
		const uzuDrumkit = 'https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main';
		const load = async (url: string, tag?: string) => {
			for (let attempt = 1; attempt <= 3; attempt++) {
				const outcome = await Promise.race([
					Promise.resolve(strudelWebaudio.samples(url, undefined, { prebake: true, tag })).then(
						() => 'loaded',
						(error: Error) => `failed: ${error?.message}`,
					),
					new Promise<string>((resolve) => setTimeout(() => resolve('no answer after 15 s'), 15000)),
				]);
				if (outcome === 'loaded') return;
				this.log('warn', `sound pack not loaded, try ${attempt} of 3: ${url} (${outcome})`);
				await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
			}
		};
		await Promise.all([
			load(`${doughSamples}/tidal-drum-machines.json`, 'drum-machines'),
			load(`${doughSamples}/piano.json`),
			load(`${doughSamples}/Dirt-Samples.json`),
			load(`${doughSamples}/vcsl.json`),
			load(`${doughSamples}/mridangam.json`),
			load(`${uzuDrumkit}/strudel.json`, 'drum-machines'),
		]);
		strudelWebaudio.aliasBank(`${todepond}/tidal-drum-machines-alias.json`);
	}

	/** The default packs, waited for at most a few seconds: the first play needs "bd", but offline use must start. */
	loadDefaultSoundsCapped(): Promise<unknown> {
		return Promise.race([this.loadDefaultSounds(), new Promise((resolve) => setTimeout(resolve, DEFAULT_SOUNDS_WAIT_MS))]);
	}

	/** Registers the samples of the workspace. Called again when the samples folder changes. */
	async loadLocal(samples: SampleMap): Promise<void> {
		if (!Object.keys(samples).length) return;
		await strudelWebaudio.samples(samples, undefined, { prebake: false, tag: 'local' });
	}

	/**
	 * `samples()` as the song sees it. Two things are added to upstream.
	 *
	 * A pack loaded by name gets that name as its tag, and the Sounds view makes a group of it. A cached `github:` pack
	 * is answered by `resolveGithubPack`. An `https://` map has no such hook upstream, so its cached copy is handed over
	 * here.
	 *
	 * A map written in the song with a remote base (`samples({ bd: 'bd/x.wav' }, 'github:user/repo')`) plays from the
	 * cache when the host has every file of it.
	 */
	readonly samples = async (map: unknown, base?: string, options: Record<string, unknown> = {}): Promise<void> => {
		if (typeof map === 'string') {
			const cached = map.startsWith('github:') ? undefined : this.cachedPacks.get(map);
			if (cached) return strudelWebaudio.samples(structuredClone(cached.map), base || cached.base, { tag: map, ...options });
			// A pack that cannot be read (offline, a wrong address, a file not pushed yet) is a warning, not an error of the
			// song: strudel.cc plays on without it. The project's own samples folder is loaded already.
			try {
				return await strudelWebaudio.samples(map, base, { tag: map, ...options });
			} catch (error) {
				this.log('warn', `samples from ${map} not loaded: ${(error as Error).message}`);
				return;
			}
		}
		const object = map && typeof map === 'object' ? (map as Record<string, unknown>) : undefined;
		const remote = base ?? object?._base;
		if (object && isRemote(remote) && !hasOwnBases(object)) {
			const local = await this.cachedFolder(remote, packFiles(object));
			this.log('info', `samples from ${remote}: ${local ? 'cache' : 'network'}`);
			if (local) return strudelWebaudio.samples(map, local, options);
		}
		return strudelWebaudio.samples(map, base, options);
	};

	/**
	 * Upstream asks this for the map of every `github:` pack (registerSamplesPrefix). A cached pack is answered from the
	 * workspace. Any other is fetched the way upstream does it, base without a trailing slash included, so a pack that
	 * fails on strudel.cc fails here.
	 */
	readonly resolveGithubPack = async (source: string): Promise<[Record<string, unknown>, string]> => {
		const cached = this.cachedPacks.get(source);
		if (cached) return [structuredClone(cached.map), cached.base];
		const address = `${githubBase(source)}strudel.json`;
		const map = await fetch(address).then((response) => response.json());
		return [map, map._base || mapFolder(address)];
	};

	/**
	 * The remote packs of the song, from the extension host. They are registered right away, so their sounds can be
	 * browsed before the song has played. When a pack arrives in the cache it is registered again, and from then on it
	 * plays from the workspace.
	 */
	async loadPacks(packs: PackInfo[]): Promise<void> {
		for (const pack of packs) {
			if (pack.cached) this.cachedPacks.set(pack.source, pack.cached);
			else if (this.cachedPacks.delete(pack.source)) {
				// The cache was emptied. Register the pack again, from the network this time.
				this.registeredPacks.delete(pack.source);
			}
			const key = `${pack.source}${pack.cached ? ' (cached)' : ''}`;
			if (this.registeredPacks.has(key)) continue;
			this.registeredPacks.add(key);
			try {
				await this.samples(pack.source);
				this.log('info', `pack ${key}: registered`);
			} catch (error) {
				this.registeredPacks.delete(key);
				this.log('warn', `pack ${pack.source} not loaded: ${(error as Error)?.message}`);
			}
		}
	}
}
