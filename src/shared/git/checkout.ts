// Brings the user's files from one commit to another. What the user changed is never written over: a file in the way
// stops it before anything is written.
import { blobHash, isLfsNote, textOf } from './bytes.ts';
import type { GitHub } from './github.ts';
import { type Blobs, GitError, type RepoState, type Work } from './state.ts';
import { pathsOf, type Tree, treeChanges } from './tree.ts';

/** Kept after a push too, to show what changed and to go back without a network. */
export const SMALL = 500_000;
/** At once, as a browser does for one server. */
const LANES = 6;

/** A clone with all it works on. */
export interface Copy {
	state: RepoState;
	work: Work;
	blobs: Blobs;
	github: GitHub;
	/** Keeps the state. */
	save(): Promise<void>;
	now(): number;
	/** Says how far it is; throws when the user stopped it. */
	report(text: string): void;
}

/** The hash of every file of the user. */
export async function hashes({ state, work }: Pick<Copy, 'state' | 'work'>): Promise<Map<string, string>> {
	const found = new Map<string, string>();
	const index: RepoState['index'] = new Map();
	for (const { path, size, written } of work.list()) {
		const known = state.index.get(path);
		const hash = known && known.size === size && known.written === written ? known.hash : await blobHash(await work.read(path));
		found.set(path, hash);
		index.set(path, { size, written, hash });
	}
	state.index = index;
	return found;
}

/** A file by its hash, from here or from GitHub. */
export async function load({ blobs, github }: Pick<Copy, 'blobs' | 'github'>, hash: string): Promise<Uint8Array> {
	const own = await blobs.get(hash);
	if (own) return own;
	const bytes = await github.file(hash);
	if (bytes.length <= SMALL && textOf(bytes) !== undefined) await blobs.put(hash, bytes);
	return bytes;
}

/** Runs `work` on each, a few at a time, and ends at the first failure. */
export async function inLanes<T>(items: readonly T[], work: (item: T) => Promise<void>): Promise<void> {
	const next = [...items];
	let failed = false;
	const lane = async () => {
		for (let item = next.shift(); item !== undefined && !failed; item = next.shift()) {
			try {
				await work(item);
			} catch (error) {
				failed = true;
				throw error;
			}
		}
	};
	await Promise.all(Array.from({ length: LANES }, lane));
}

const expected = (tree: Tree, path: string): string | undefined => {
	const entry = tree.get(path);
	return entry?.left ? undefined : entry?.hash;
};

/** The files that the way from one commit to another would write over. */
function inTheWay(files: ReadonlyMap<string, string>, from: Tree, to: Tree): string[] {
	const changed = treeChanges(from, to);
	const going = new Set(changed.filter(({ kind }) => kind === 'removed').map(({ path }) => path));
	const blocked = changed.filter(({ path }) => files.get(path) !== expected(to, path) && files.get(path) !== expected(from, path)).map(({ path }) => path);
	const coming = new Set(changed.filter(({ kind }) => kind === 'added').map(({ path }) => path));
	const foldersAbove = (path: string) => path.split('/').slice(1).map((_, i) => path.split('/').slice(0, i + 1).join('/'));
	// A file of the user where a folder comes, and the other way round.
	for (const path of coming) blocked.push(...foldersAbove(path).filter((above) => files.has(above) && !going.has(above)));
	for (const path of files.keys()) if (!going.has(path) && foldersAbove(path).some((above) => coming.has(above))) blocked.push(path);
	return [...new Set(blocked)].sort();
}

/** What was left out of a list before is left out of the next one too. */
function inherit(from: Tree, to: Tree): void {
	for (const [path, entry] of to) {
		const before = from.get(path);
		if (before?.left && before.hash === entry.hash) entry.left = before.left;
	}
}

/** Writes what differs between two commits into the user's files, and gives back how many files that were. */
export async function checkout(copy: Copy, from: Tree, to: Tree): Promise<number> {
	inherit(from, to);
	const check = async () => {
		const files = await hashes(copy);
		const blocked = inTheWay(files, from, to);
		if (blocked.length) throw new GitError('blocked', 'You changed files that would be written over. Commit or discard them first.', blocked);
		return files;
	};
	const files = await check();
	const paths = treeChanges(from, to).map(({ path }) => path).filter((path) => files.get(path) !== expected(to, path));
	const loaded = new Map<string, Uint8Array>();
	// All of them before the first is written: a network that goes leaves the files as they were.
	await inLanes(paths.filter((path) => expected(to, path) !== undefined), async (path) => {
		const bytes = await load(copy, to.get(path)!.hash);
		if (isLfsNote(bytes)) to.get(path)!.left = 'lfs';
		else loaded.set(path, bytes);
		copy.report(`${loaded.size} of ${paths.length} files`);
	});
	// The user may have gone on typing meanwhile.
	await check();
	for (const path of paths) if (expected(to, path) === undefined && files.has(path)) await copy.work.remove(path);
	for (const [path, bytes] of loaded) await copy.work.write(path, bytes);
	return paths.length;
}

/** Drops the contents nobody asks for any more. */
export async function tidy({ state, blobs }: Pick<Copy, 'state' | 'blobs'>): Promise<void> {
	const branches = [...state.branches.values()];
	const needed = new Set(branches.flatMap(({ outbox }) => outbox.flatMap(({ changes }) => changes.flatMap(([, entry]) => entry?.hash ?? []))));
	const trees = branches.flatMap(({ tree, outbox }) => [tree, ...outbox.map((commit) => commit.tree)]);
	const wanted = new Set(trees.flatMap((tree) => pathsOf(tree).map((path) => tree.get(path)!.hash)));
	await blobs.keep(needed, wanted, SMALL);
}
