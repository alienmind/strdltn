// Which version of the web editor the page gets, and what it is called. The service worker keeps the files of each version
// in a cache of its own, and one more cache says which of them is taken. The page and all its workers read it there, so a
// new version is taken at once: a browser may keep the old worker for minutes, as long as it still answers a request.

/** The part of the browser's cache storage that is used here. */
export type Stores = Pick<CacheStorage, 'open'>;

const TAKEN = 'strdltn-taken';
/** An address as a cache wants it. Nothing is ever fetched from it. */
const KEY = '/strdltn-taken-version';

export async function takenVersion(stores: Stores): Promise<string | undefined> {
	return (await (await stores.open(TAKEN)).match(KEY))?.text();
}

export async function takeVersion(stores: Stores, version: string): Promise<void> {
	await (await stores.open(TAKEN)).put(KEY, new Response(version));
}

/**
 * What a page asks a version that waits: its name, or to be the one that is used. Both are answered with its name. `leave`
 * goes to the version before: the page needs nothing more that it still loads.
 */
export type VersionQuestion = 'version' | 'take' | 'leave';

const commitOf = (build: string): string | undefined => /^(?:.+-\d+-g)?([0-9a-f]{7,40})(?:-dirty)?$/.exec(build)?.[1];

/** The source code of exactly this build, which the license asks a page to offer. */
export const sourceUrl = (build: string): string => `https://github.com/alienmind/strdltn/tree/${commitOf(build) ?? build.replace(/-dirty$/, '')}`;

/** The name in the status line. Between two releases it has the commit, since the number is still that of the next one. */
export function versionLabel(version: string, build: string): string {
	const commit = commitOf(build);
	return commit ? `v${version} (${commit})` : build;
}
