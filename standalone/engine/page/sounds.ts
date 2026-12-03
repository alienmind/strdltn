// The sounds of the engine page: the default packs of strudel.cc, and `samples()` as the song sees it.
import * as strudelWebaudio from '@strudel/webaudio';
import { githubBase } from '../../../src/shared/packs';

type Warn = (message: string) => void;

/**
 * The sounds strudel.cc loads by default, with the tags the website adds. A copy of `loadDefaultSounds` in
 * src/webview/main.ts (not exported there, and that file is not ours to change in this spike): three tries per pack,
 * a try that hangs given up after 15 seconds.
 */
export async function loadDefaultSounds(warn: Warn): Promise<void> {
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
			warn(`sound pack not loaded, try ${attempt} of 3: ${url} (${outcome})`);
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

function isMap(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Upstream asks this for the map of every `github:` pack (registerSamplesPrefix). A pack the server has on disk at
 * the same commit (the template's own samples) comes from there. Any other comes from GitHub, with the folder of the
 * pack as its base when the map names none: upstream joins its base to the file names without a slash, and a map
 * without `_base` (ours) gives `.../samplessos-vocals/...`.
 */
export async function resolveGithubPack(source: string): Promise<[Record<string, unknown>, string]> {
	const local: unknown = await fetch(`/pack?source=${encodeURIComponent(source)}`).then((response) => response.json());
	if (isMap(local) && isMap(local.map) && typeof local.base === 'string') return [local.map, local.base];
	const base = githubBase(source);
	const map: unknown = await fetch(`${base}strudel.json`).then((response) => response.json());
	if (!isMap(map)) throw new Error(`${source}: strudel.json is not a sample map`);
	return [map, typeof map._base === 'string' ? map._base : base];
}

/**
 * `samples()` in the song's scope. A pack that cannot be read is a warning, not an error of the song: strudel.cc
 * plays on without it.
 */
export function songSamples(warn: Warn) {
	return async (map: unknown, base?: string, options: Record<string, unknown> = {}): Promise<void> => {
		if (typeof map !== 'string') return strudelWebaudio.samples(map, base, options);
		try {
			return await strudelWebaudio.samples(map, base, { tag: map, ...options });
		} catch (error) {
			warn(`samples from ${map} not loaded: ${(error as Error).message}`);
		}
	};
}
