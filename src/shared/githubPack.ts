// The parts of a `github:` sample pack name, so that a pack of a repository we have on disk can be served from it
// instead of the network. The defaults are those of `githubBase` in packs.ts (upstream's `githubPath`).

export interface GithubPack {
	/** `user/repo`. */
	repo: string;
	/** The branch, tag or commit; `main` when the name gives none. */
	ref: string;
	/** The folder below the repository, without slashes at the ends; empty for the root. */
	path: string;
}

/** The repository, ref and folder a `github:` name points at. Undefined for anything else or a name with `..`. */
export function githubPack(source: string): GithubPack | undefined {
	if (!source.startsWith('github:')) return undefined;
	const parts = source.slice('github:'.length).split('/').filter(Boolean);
	const [user, repo = 'samples', ref = 'main', ...rest] = parts;
	if (!user || parts.some((part) => part === '..' || part === '.')) return undefined;
	return { repo: `${user}/${repo}`, ref, path: rest.join('/') };
}

/** True when `ref` can be passed to git as a revision: a commit, branch or tag name, never an option. */
export function safeRef(ref: string): boolean {
	return /^[\w][\w.\-/]*$/.test(ref) && !ref.includes('..');
}
