// What a user does with a clone, whatever asks for it: the page's Files view or a line that is typed. Push and pull are
// in send.ts.
import { isIgnored, parseGitignore } from '../gitignore.ts';
import { blobHash, isLfsNote, textOf } from './bytes.ts';
import { checkout, type Copy, hashes, inLanes, load } from './checkout.ts';
import { diffHunks, type Hunk } from './diff.ts';
import { type GitHub, MAX_FILE } from './github.ts';
import { isBranchName, isHash, isSafePath, isWorkflow, MAX_MESSAGE } from './names.ts';
import { addCommit, type Branch, branchOf, GitError, type PastCommit, type RepoState, tipOf } from './state.ts';
import { type Change, fileChanges, type Tree, treeChanges, treeWith } from './tree.ts';

/** More would take hours through the API, and a phone could not list them. */
const MAX_FILES = 5000;
/** A longer text is not compared line by line. */
const MAX_DIFF = 1_000_000;

// ---- clone

/** A repository before it is cloned: what would come. */
export interface Found {
	branch: string;
	commit: string;
	tree: Tree;
	files: number;
	bytes: number;
}

export async function look(github: GitHub): Promise<Found> {
	const branch = await github.mainBranch();
	const commit = await github.head(branch);
	if (!commit) throw new GitError('refused', 'This repository is empty. Make a first file in it at GitHub, a README for example, and clone it then.');
	const { tree, bytes } = await github.files(commit);
	const files = [...tree.values()].filter(({ left }) => !left).length;
	if (files > MAX_FILES) throw new GitError('refused', `This repository has ${files} files. The web page takes up to ${MAX_FILES}.`);
	return { branch, commit, tree, files, bytes };
}

export const newState = (folder: string, repo: string, { branch, commit, tree }: Found): RepoState => ({
	version: 1,
	id: crypto.randomUUID(),
	folder,
	repo,
	branch,
	branches: new Map([[branch, { name: branch, base: commit, tree, outbox: [], made: false }]]),
	index: new Map(),
	past: [],
	auto: true,
});

/** Writes the files of a new clone one by one, so that a large one is never in memory as a whole. */
export async function fill(copy: Copy): Promise<void> {
	const { tree } = branchOf(copy.state);
	const entries = [...tree].filter(([, { left }]) => !left);
	let done = 0;
	await inLanes(entries, async ([path, entry]) => {
		const bytes = await load(copy, entry.hash);
		if (isLfsNote(bytes)) entry.left = 'lfs';
		else await copy.work.write(path, bytes);
		copy.report(`${++done} of ${entries.length} files`);
	});
}

// ---- what changed

async function ignoredIn({ work }: Copy, files: Iterable<string>): Promise<(path: string) => boolean> {
	const sets: { folder: string; rules: ReturnType<typeof parseGitignore> }[] = [];
	for (const path of files) {
		if (path !== '.gitignore' && !path.endsWith('/.gitignore')) continue;
		sets.push({ folder: path.slice(0, -'.gitignore'.length), rules: parseGitignore(textOf(await work.read(path)) ?? '') });
	}
	return (path) => sets.some(({ folder, rules }) => path.startsWith(folder) && isIgnored(rules, path.slice(folder.length)));
}

/** What the user changed since the newest commit, pushed or not. */
export async function changes(copy: Copy): Promise<Change[]> {
	const files = await hashes(copy);
	return fileChanges(tipOf(branchOf(copy.state)), files, await ignoredIn(copy, files.keys()));
}

/** One side of a comparison, or nothing where the file is not there. */
type Side = Uint8Array | undefined;
export type FileDiff = { kind: 'text'; hunks: Hunk[] } | { kind: 'other'; before?: number; after?: number };

function compare(before: Side, after: Side): FileDiff {
	const [a, b] = [before, after].map((side) => (side ? (side.length <= MAX_DIFF ? textOf(side) : undefined) : ''));
	if (a !== undefined && b !== undefined) return { kind: 'text', hunks: diffHunks(a, b) };
	return { kind: 'other', ...(before ? { before: before.length } : {}), ...(after ? { after: after.length } : {}) };
}

const sideOf = async (copy: Copy, tree: Tree, path: string): Promise<Side> => {
	const entry = tree.get(path);
	return entry && !entry.left ? load(copy, entry.hash) : undefined;
};

/** A file of the user beside the newest commit. */
export async function fileDiff(copy: Copy, path: string): Promise<FileDiff> {
	const here = copy.work.list().some((file) => file.path === path);
	return compare(await sideOf(copy, tipOf(branchOf(copy.state)), path), here ? await copy.work.read(path) : undefined);
}

/** Puts files back as they are in the newest commit. One that is new there goes. */
export async function discard(copy: Copy, paths: readonly string[]): Promise<void> {
	const tip = tipOf(branchOf(copy.state));
	const loaded = new Map<string, Side>();
	for (const path of paths) loaded.set(path, await sideOf(copy, tip, path));
	for (const [path, bytes] of loaded) await (bytes ? copy.work.write(path, bytes) : copy.work.remove(path));
}

// ---- commits

/** What GitHub or the relay would refuse is refused here: a commit in the outbox that cannot go would hold up all after it. */
function checkCommit(paths: readonly string[], message: string): void {
	if (message.length > MAX_MESSAGE) throw new GitError('refused', `The message is longer than ${MAX_MESSAGE} characters.`);
	const wrong = paths.filter((path) => !isSafePath(path) || isWorkflow(path));
	if (wrong.length) throw new GitError('refused', 'These cannot be committed from the web page. Take their tick away.', wrong);
}

/** Writes a commit to the outbox. It needs no network. */
export async function commit(copy: Copy, paths: readonly string[], message: string): Promise<void> {
	const { state, work, blobs } = copy;
	const branch = branchOf(state);
	const wanted = new Set(paths);
	const chosen = (await changes(copy)).filter(({ path }) => wanted.has(path));
	if (!message.trim()) throw new GitError('refused', 'A commit needs a message that says what changed.');
	if (!chosen.length) throw new GitError('refused', 'Choose at least one changed file.');
	checkCommit(chosen.map(({ path }) => path), message);
	const sizes = new Map(work.list().map(({ path, size }) => [path, size]));
	const large = chosen.map(({ path }) => path).filter((path) => (sizes.get(path) ?? 0) > MAX_FILE);
	if (large.length) throw new GitError('refused', `Larger than ${MAX_FILE / 1e6} MB, which GitHub does not take from a web page: ${large.join(', ')}`, large);
	const files = await hashes(copy);
	// What the commit holds is kept apart from the files, which go on changing: also while this reads them.
	for (const { path, kind } of chosen) {
		if (kind === 'removed') continue;
		const bytes = await work.read(path);
		files.set(path, await blobHash(bytes));
		await blobs.put(files.get(path)!, bytes);
	}
	addCommit(branch, treeWith(tipOf(branch), files, chosen.map(({ path }) => path)), { message: message.trim(), time: copy.now() });
	await copy.save();
}

function ownCommits(branch: Branch): PastCommit[] {
	return branch.outbox.map(({ id, message, time }) => ({ id, message, time, author: '', local: true })).reverse();
}

/** The newest commits first, those of the outbox on top. Later pages are at GitHub only. */
export async function history(copy: Copy, page: number): Promise<PastCommit[]> {
	const { state, github } = copy;
	const branch = branchOf(state);
	if (page > 1) return github.history(branch.base, page);
	try {
		state.past = await github.history(branch.base, 1);
		await copy.save();
	} catch (error) {
		if (!(error instanceof GitError) || !state.past.length) throw error;
		// Without a network, what was seen last: unless it is of another branch.
		const at = state.past.findIndex(({ id }) => id === branch.base);
		return [...ownCommits(branch), ...(at < 0 ? [] : state.past.slice(at))];
	}
	return [...ownCommits(branch), ...state.past];
}

/** The files of a commit, and of the one before it. */
async function treesOf({ state, github }: Copy, id: string): Promise<{ before: Tree; after: Tree }> {
	const { outbox, tree, base } = branchOf(state);
	const at = outbox.findIndex((one) => one.id === id);
	if (at > 0) return { before: outbox[at - 1]!.tree, after: outbox[at]!.tree };
	if (at === 0) {
		const [parent = base] = outbox[0]!.parents;
		return { before: parent === base ? tree : (await github.files(parent)).tree, after: outbox[0]!.tree };
	}
	if (!isHash(id)) throw new GitError('missing', 'This commit is not in the branch any more.');
	const [parent] = (await github.commit(id)).parents;
	return { before: parent ? (await github.files(parent)).tree : new Map(), after: (await github.files(id)).tree };
}

export async function commitChanges(copy: Copy, id: string): Promise<Change[]> {
	const { before, after } = await treesOf(copy, id);
	return treeChanges(before, after);
}

export async function commitDiff(copy: Copy, id: string, path: string): Promise<FileDiff> {
	const { before, after } = await treesOf(copy, id);
	return compare(await sideOf(copy, before, path), await sideOf(copy, after, path));
}

/**
 * Makes the files what they were at a commit. The commits after it stay: going back is a change like any other, to look at, to
 * commit or to discard.
 */
export async function goBack(copy: Copy, id: string): Promise<number> {
	const open = (await changes(copy)).filter(({ kind }) => kind !== 'added');
	if (open.length) throw new GitError('blocked', 'Commit or discard your changes first. They would be lost.', open.map(({ path }) => path));
	const { state, github } = copy;
	const branch = branchOf(state);
	const own = branch.outbox.find((one) => one.id === id);
	return checkout(copy, tipOf(branch), own?.tree ?? (id === branch.base ? branch.tree : (await github.files(id)).tree));
}

// ---- branches

/** Every branch, here or at GitHub. Without a network those that are here. */
export async function branchNames({ state, github }: Copy): Promise<{ names: string[]; all: boolean }> {
	const own = [...state.branches.keys()];
	try {
		return { names: [...new Set([...own, ...(await github.branches())])].sort(), all: true };
	} catch (error) {
		if (error instanceof GitError) return { names: own.sort(), all: false };
		throw error;
	}
}

/** Goes to another branch. Changes that are in no commit come along where the two branches have the same file. */
export async function switchTo(copy: Copy, name: string): Promise<void> {
	const { state, github } = copy;
	if (name === state.branch) return;
	let branch = state.branches.get(name);
	if (!branch) {
		const base = await github.head(name);
		if (!base) throw new GitError('missing', `There is no branch ${name}.`);
		branch = { name, base, tree: (await github.files(base)).tree, outbox: [], made: false };
	}
	await checkout(copy, tipOf(branchOf(state)), tipOf(branch));
	state.branches.set(name, branch);
	state.branch = name;
	await copy.save();
}

/** A new branch at the newest commit, with the commits that are not pushed. It needs no network. */
export async function makeBranch(copy: Copy, name: string): Promise<void> {
	const { state } = copy;
	if (!isBranchName(name)) throw new GitError('refused', `"${name}" cannot be the name of a branch. Letters, numbers, - and / can.`);
	if (state.branches.has(name)) throw new GitError('refused', `There is a branch ${name} already.`);
	const from = branchOf(state);
	state.branches.set(name, { ...from, name, outbox: structuredClone(from.outbox), made: true });
	state.branch = name;
	await copy.save();
}

