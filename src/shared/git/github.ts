// The parts of GitHub's REST API that stand for git, for one repository: branches, commits, lists of files and files.
// What comes back is checked here.
import { toBase64 } from '../bytesJson.ts';
import { blobHash, textOf } from './bytes.ts';
import { inAddress, isHash, isSafePath } from './names.ts';
import { GitError, type PastCommit } from './state.ts';
import type { Entry, Mode, Tree } from './tree.ts';

/** Asks GitHub about one repository: `path` is what follows `/repos/<owner>/<name>/`. Throws a GitError. */
export interface Line {
	json(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<unknown>;
	bytes(path: string): Promise<Uint8Array>;
}

/** GitHub gives and takes no larger file through its API, and a relay at Cloudflare takes 100 MB with the base64 around it. */
export const MAX_FILE = 70_000_000;
/** A text up to this size goes with the list of files: GitHub allows some 80 new things a minute, and a file of its own is one. */
const INLINE = 100_000;
const MAX_LIST = 400_000;
const MAX_ENTRIES = 500;
const MODES: readonly string[] = ['100644', '100755', '120000', '160000'] satisfies Mode[];

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === 'object' && value !== null ? (value as Json) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

function hash(value: unknown): string {
	if (!isHash(value)) throw new GitError('refused', 'GitHub gave an answer that is not understood.');
	return value;
}

/** Where the answer may be that there is none. */
async function orNone<T>(work: Promise<T>): Promise<T | undefined> {
	try {
		return await work;
	} catch (error) {
		if (error instanceof GitError && error.trouble === 'missing') return undefined;
		throw error;
	}
}

function entryOf(path: string, item: Json): Entry | undefined {
	const mode = text(item.mode);
	// A folder is in the list for its own sake: its files are too.
	if (item.type === 'tree' || !MODES.includes(mode)) return undefined;
	const entry: Entry = { hash: hash(item.sha), mode: mode as Mode };
	if (mode === '120000') entry.left = 'link';
	else if (mode === '160000') entry.left = 'module';
	else if (!isSafePath(path)) entry.left = 'name';
	else if (Number(item.size) > MAX_FILE) entry.left = 'large';
	return entry;
}

interface Sent {
	path: string;
	mode: string;
	type: 'blob';
	sha?: string | null;
	content?: string;
}

export class GitHub {
	private readonly line: Line;

	constructor(line: Line) {
		this.line = line;
	}

	async mainBranch(): Promise<string> {
		return text(object(await this.line.json('GET', '')).default_branch);
	}

	/** The commit a branch is at, or nothing when GitHub has no such branch. */
	async head(branch: string): Promise<string | undefined> {
		const answer = await orNone(this.line.json('GET', `git/ref/heads/${inAddress(branch)}`));
		return answer === undefined ? undefined : hash(object(object(answer).object).sha);
	}

	async branches(): Promise<string[]> {
		const names = list(await this.line.json('GET', 'git/matching-refs/heads/')).map((one) => text(object(one).ref));
		return names.filter((name) => name.startsWith('refs/heads/')).map((name) => name.slice('refs/heads/'.length));
	}

	async commit(id: string): Promise<{ tree: string; parents: string[] }> {
		const answer = object(await this.line.json('GET', `git/commits/${id}`));
		return { tree: hash(object(answer.tree).sha), parents: list(answer.parents).map((parent) => hash(object(parent).sha)) };
	}

	/** The files of a commit, with what they weigh together. */
	async files(commit: string): Promise<{ tree: Tree; bytes: number }> {
		const answer = object(await this.line.json('GET', `git/trees/${(await this.commit(commit)).tree}?recursive=1`));
		if (answer.truncated) throw new GitError('refused', 'This repository has too many files for the web page.');
		const tree = new Map<string, Entry>();
		let bytes = 0;
		for (const item of list(answer.tree).map(object)) {
			const path = text(item.path);
			const entry = entryOf(path, item);
			if (!entry) continue;
			tree.set(path, entry);
			if (!entry.left) bytes += Number(item.size) || 0;
		}
		return { tree, bytes };
	}

	/** A file by its hash, which is also the proof that it came whole. */
	async file(id: string): Promise<Uint8Array> {
		const bytes = await this.line.bytes(`git/blobs/${id}`);
		if ((await blobHash(bytes)) !== id) throw new GitError('refused', 'A file came damaged from GitHub. Try again.');
		return bytes;
	}

	/** Whether `later` has `commit` in its history. */
	async follows(commit: string, later: string): Promise<boolean> {
		const answer = await orNone(this.line.json('GET', `compare/${commit}...${later}?per_page=1`));
		return ['ahead', 'identical'].includes(text(object(answer).status));
	}

	/** Thirty commits up to `commit`, the newest first. `page` from 1. */
	async history(commit: string, page: number): Promise<PastCommit[]> {
		return list(await this.line.json('GET', `commits?sha=${commit}&per_page=30&page=${page}`)).map((item) => {
			const { sha, commit: about } = object(item);
			const author = object(object(about).author);
			return { id: hash(sha), message: text(object(about).message), time: Date.parse(text(author.date)) || 0, author: text(author.name), local: false };
		});
	}

	// ---- what is written

	/** Makes the list of files that differs from `base` by `changes`. `read` gives the files GitHub does not have yet. */
	async makeTree(base: string, changes: readonly [string, Entry | undefined][], read: (id: string) => Promise<Uint8Array | undefined>): Promise<string> {
		let tree = base;
		let part: Sent[] = [];
		let size = 0;
		const send = async () => {
			if (part.length) tree = hash(object(await this.line.json('POST', 'git/trees', { base_tree: tree, tree: part })).sha);
			[part, size] = [[], 0];
		};
		for (const [path, entry] of changes) {
			const one = await this.sent(path, entry, read);
			const weight = path.length + (one.content?.length ?? 0) * 3;
			if (size + weight > MAX_LIST || part.length >= MAX_ENTRIES) await send();
			part.push(one);
			size += weight;
		}
		await send();
		return tree;
	}

	private async sent(path: string, entry: Entry | undefined, read: (id: string) => Promise<Uint8Array | undefined>): Promise<Sent> {
		if (!entry) return { path, mode: '100644', type: 'blob', sha: null };
		const about = { path, mode: entry.mode, type: 'blob' as const };
		const bytes = await read(entry.hash);
		// What we do not have came from GitHub.
		if (!bytes) return { ...about, sha: entry.hash };
		const content = bytes.length <= INLINE ? textOf(bytes) : undefined;
		if (content !== undefined) return { ...about, content };
		const made = object(await this.line.json('POST', 'git/blobs', { content: toBase64(bytes), encoding: 'base64' }));
		if (made.sha !== entry.hash) throw new GitError('refused', `${path} did not reach GitHub whole. Try again.`);
		return { ...about, sha: entry.hash };
	}

	async makeCommit(commit: { message: string; tree: string; parents: string[]; time: number }): Promise<string> {
		const date = `${new Date(commit.time).toISOString().slice(0, 19)}Z`;
		return hash(object(await this.line.json('POST', 'git/commits', { message: commit.message, tree: commit.tree, parents: commit.parents, date })).sha);
	}

	/** False when the branch at GitHub has commits that `commit` does not stand on: nothing is ever overwritten. */
	moveBranch(name: string, commit: string): Promise<boolean> {
		return this.unlessTaken(this.line.json('PATCH', `git/refs/heads/${inAddress(name)}`, { sha: commit }));
	}

	/** False when there is a branch of that name already. */
	makeBranch(name: string, commit: string): Promise<boolean> {
		return this.unlessTaken(this.line.json('POST', 'git/refs', { ref: `refs/heads/${name}`, sha: commit }));
	}

	private async unlessTaken(work: Promise<unknown>): Promise<boolean> {
		try {
			await work;
			return true;
		} catch (error) {
			if (error instanceof GitError && error.trouble === 'blocked') return false;
			throw error;
		}
	}
}
