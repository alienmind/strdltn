// What the browser knows of a cloned repository: the branches with their commits that are not at GitHub yet (the outbox),
// and what the user's files were like when they were last read.
import { type Change, type Entry, type Tree, treeChanges } from './tree.ts';

/** Why something did not go on. The page says it and, for the first four, what to do. */
export type Trouble = 'offline' | 'signedOut' | 'locked' | 'busy' | 'blocked' | 'missing' | 'refused' | 'stopped';

export class GitError extends Error {
	readonly trouble: Trouble;
	/** The files it is about. */
	readonly paths: readonly string[];

	constructor(trouble: Trouble, message: string, paths: readonly string[] = []) {
		super(message);
		this.trouble = trouble;
		this.paths = paths;
	}
}

/** A commit made here. It has no name of git's until GitHub has made it. */
export interface LocalCommit {
	id: string;
	message: string;
	time: number;
	/** Commits at GitHub by their hash, and ours by their `id`. A join of two sides has both. */
	parents: string[];
	tree: Tree;
	/** What is different from the first parent: the new entry, or nothing for a file that went. */
	changes: [path: string, entry: Entry | undefined][];
	/** Made at GitHub, where no branch has it yet: a push that was cut off goes on from here. */
	sent?: { hash: string; tree: string };
}

export interface Branch {
	name: string;
	/** The commit at GitHub it stands on, and its files. */
	base: string;
	tree: Tree;
	outbox: LocalCommit[];
	/** Made here, and not at GitHub yet. */
	made: boolean;
}

export interface PastCommit {
	/** git's hash, or the `id` of one that is not pushed. */
	id: string;
	message: string;
	time: number;
	author: string;
	local: boolean;
}

export interface RepoState {
	version: 1;
	/** Its own name among the clones, whatever its folder is called. */
	id: string;
	/** The folder it is in, from the folder of the project. */
	folder: string;
	/** `owner/name` at GitHub. */
	repo: string;
	branch: string;
	branches: Map<string, Branch>;
	/** The hash of each file as it was last read, so that only changed files are read again. */
	index: Map<string, { size: number; written: number; hash: string }>;
	/** The newest commits at GitHub, to look at without a network. */
	past: PastCommit[];
	pushedAt?: number;
	/** Commits go to GitHub by themselves. */
	auto: boolean;
}

/** The user's files of one repository, by their path in it. */
export interface Work {
	list(): { path: string; size: number; written: number }[];
	read(path: string): Promise<Uint8Array>;
	write(path: string, bytes: Uint8Array): Promise<void>;
	remove(path: string): Promise<void>;
}

/** The contents of files by their hash. */
export interface Blobs {
	get(hash: string): Promise<Uint8Array | undefined>;
	put(hash: string, bytes: Uint8Array): Promise<void>;
	/** Drops what is neither `needed` nor a small one that is `wanted`. */
	keep(needed: ReadonlySet<string>, wanted: ReadonlySet<string>, small: number): Promise<void>;
}

export const branchOf = (state: RepoState): Branch => {
	const branch = state.branches.get(state.branch);
	if (!branch) throw new GitError('missing', `${state.folder} has no branch ${state.branch}.`);
	return branch;
};

/** The files of the newest commit, pushed or not. */
export const tipOf = ({ tree, outbox }: Branch): Tree => outbox.at(-1)?.tree ?? tree;

/** How many commits are only here, in all branches. */
export const unpushed = (state: RepoState): number => [...state.branches.values()].reduce((sum, { outbox }) => sum + outbox.length, 0);

/** Puts a commit at the end of the outbox. `second`: the other side of a join. */
export function addCommit(branch: Branch, tree: Tree, { message, time, second }: { message: string; time: number; second?: string }): LocalCommit {
	const before = tipOf(branch);
	const commit: LocalCommit = {
		id: `local-${crypto.randomUUID()}`,
		message,
		time,
		parents: [branch.outbox.at(-1)?.id ?? branch.base, ...(second ? [second] : [])],
		tree,
		changes: treeChanges(before, tree).map(({ path }: Change) => [path, tree.get(path)]),
	};
	branch.outbox.push(commit);
	return commit;
}

/** GitHub has the first `count` commits of the outbox in its branch. */
export function settle(branch: Branch, count: number): void {
	const gone = branch.outbox.splice(0, count);
	const last = gone.at(-1);
	if (!last?.sent) return;
	const names = new Map(gone.map(({ id, sent }) => [id, sent!.hash]));
	branch.base = last.sent.hash;
	branch.tree = last.tree;
	branch.made = false;
	for (const commit of branch.outbox) commit.parents = commit.parents.map((id) => names.get(id) ?? id);
}
