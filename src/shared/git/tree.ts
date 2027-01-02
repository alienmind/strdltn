// The files of a commit by their path, and what two or three such lists say together. Pure.

export type Mode = '100644' | '100755' | '120000' | '160000';
/** Why a file of the repository is not in the browser. It stays in the repository as it is. */
export type Left = 'link' | 'module' | 'name' | 'lfs' | 'large';

export interface Entry {
	hash: string;
	mode: Mode;
	left?: Left;
}

export type Tree = ReadonlyMap<string, Entry>;

export interface Change {
	path: string;
	kind: 'added' | 'changed' | 'removed';
}

const same = (a: Entry | undefined, b: Entry | undefined): boolean => a?.hash === b?.hash && a?.mode === b?.mode;

/** Every path of the lists, in the order of a list of files. */
export const pathsOf = (...trees: ReadonlyMap<string, unknown>[]): string[] => [...new Set(trees.flatMap((tree) => [...tree.keys()]))].sort();

export function treeChanges(from: Tree, to: Tree): Change[] {
	return pathsOf(from, to).flatMap((path): Change[] => {
		const [before, after] = [from.get(path), to.get(path)];
		if (same(before, after)) return [];
		return [{ path, kind: !before ? 'added' : after ? 'changed' : 'removed' }];
	});
}

/** What the files of the user changed. `files`: the hash of each file that is there. */
export function fileChanges(tree: Tree, files: ReadonlyMap<string, string>, ignored: (path: string) => boolean): Change[] {
	return pathsOf(tree, files).flatMap((path): Change[] => {
		const [entry, hash] = [tree.get(path), files.get(path)];
		if (!entry) return ignored(path) ? [] : [{ path, kind: 'added' }];
		if (hash === undefined) return entry.left ? [] : [{ path, kind: 'removed' }];
		return hash === entry.hash ? [] : [{ path, kind: 'changed' }];
	});
}

/** The list after a commit of `paths`: what is not among them stays as it was. */
export function treeWith(tree: Tree, files: ReadonlyMap<string, string>, paths: Iterable<string>): Tree {
	const next = new Map(tree);
	for (const path of paths) {
		const hash = files.get(path);
		if (hash === undefined) next.delete(path);
		else next.set(path, { hash, mode: tree.get(path)?.mode === '100755' ? '100755' : '100644' });
	}
	return next;
}

export type Joined = { tree: Tree } | { both: string[] };

/** A name that is a file on one side and a folder on the other. */
function foldersInTheWay(tree: Tree): string[] {
	return [...tree.keys()].filter((path) => path.split('/').some((_, i, names) => i > 0 && tree.has(names.slice(0, i).join('/'))));
}

/** Puts two lists together that came from one. `both`: the files that changed on both sides, each in its own way. */
export function joinTrees(base: Tree, ours: Tree, theirs: Tree): Joined {
	const tree = new Map<string, Entry>();
	const both: string[] = [];
	for (const path of pathsOf(base, ours, theirs)) {
		const [was, mine, other] = [base.get(path), ours.get(path), theirs.get(path)];
		if (!same(mine, other) && !same(was, mine) && !same(was, other)) both.push(path);
		const entry = same(was, mine) ? other : mine;
		if (entry) tree.set(path, entry);
	}
	both.push(...foldersInTheWay(tree).filter((path) => !both.includes(path)));
	return both.length ? { both: both.sort() } : { tree };
}
