// A GitHub for tests: one repository in memory that answers the requests of github.ts as the real one does, with what it
// refuses. Nothing of the product uses it.
import { fromBase64 } from '../bytesJson.ts';
import { blobHash } from './bytes.ts';

interface Item {
	path: string;
	mode: string;
	type: string;
	sha: string;
	size?: number;
}
interface Made {
	tree: string;
	parents: string[];
	message: string;
	author: { name: string; email: string; date: string };
}
export interface Answer {
	status: number;
	json?: unknown;
	bytes?: Uint8Array;
}

type Body = Record<string, unknown>;
const refused = (status: number, message: string): Answer => ({ status, json: { message } });
const notThere = () => refused(404, 'Not Found');

export class FakeGitHub {
	readonly blobs = new Map<string, Uint8Array>();
	readonly trees = new Map<string, Map<string, Item>>();
	readonly commits = new Map<string, Made>();
	readonly refs = new Map<string, string>();
	readonly asked: string[] = [];
	/** A branch that nobody may push to. */
	closed = '';

	/** Somebody else's commit: `files` to write, or undefined to remove. Gives back its hash. */
	async commit(branch: string, files: Record<string, string | Uint8Array | undefined>, message = 'theirs', onto = this.refs.get(branch)): Promise<string> {
		const items = new Map(onto ? this.trees.get(this.commits.get(onto)!.tree) : []);
		for (const [path, content] of Object.entries(files)) {
			if (content === undefined) items.delete(path);
			else items.set(path, await this.item(path, typeof content === 'string' ? new TextEncoder().encode(content) : content));
		}
		const sha = await this.made({ tree: await this.list(items), parents: onto ? [onto] : [], message, author: { name: 'Somebody', email: 's@example.com', date: '2027-01-01T00:00:00Z' } });
		this.refs.set(branch, sha);
		return sha;
	}

	/** What a file holds at the end of a branch. */
	text(branch: string, path: string): string | undefined {
		const item = this.files(branch).get(path);
		return item && new TextDecoder().decode(this.blobs.get(item.sha));
	}

	files(branch: string): Map<string, Item> {
		return this.trees.get(this.commits.get(this.refs.get(branch)!)!.tree)!;
	}

	/** The messages of a branch, the newest first. */
	log(branch: string): string[] {
		return this.before(this.refs.get(branch)!).map((sha) => this.commits.get(sha)!.message);
	}

	private async item(path: string, bytes: Uint8Array, mode = '100644'): Promise<Item> {
		const sha = await blobHash(bytes);
		this.blobs.set(sha, bytes);
		return { path, mode, type: 'blob', sha, size: bytes.length };
	}

	private async list(items: Map<string, Item>): Promise<string> {
		const sha = await blobHash(new TextEncoder().encode(`tree${JSON.stringify([...items.values()].map((item) => [item.path, item.mode, item.sha]).sort())}`));
		this.trees.set(sha, items);
		return sha;
	}

	private async made(commit: Made): Promise<string> {
		const sha = await blobHash(new TextEncoder().encode(`commit${JSON.stringify(commit)}`));
		this.commits.set(sha, commit);
		return sha;
	}

	/** A commit and all before it, each once. */
	private before(sha: string): string[] {
		const found = [sha];
		for (let i = 0; i < found.length; i++) for (const parent of this.commits.get(found[i]!)?.parents ?? []) if (!found.includes(parent)) found.push(parent);
		return found;
	}

	/** `path`: what follows `/repos/<owner>/<name>/`. */
	async answer(method: string, path: string, body: Body = {}): Promise<Answer> {
		this.asked.push(`${method} ${path}`);
		const [route = '', query = ''] = path.split('?');
		const names = route.split('/').map(decodeURIComponent);
		if (method === 'GET') return this.read(route, names, new URLSearchParams(query));
		if (route === 'git/blobs') return { status: 201, json: { sha: (await this.item('', fromBase64(String(body.content)))).sha } };
		if (route === 'git/trees') return this.newTree(body);
		if (route === 'git/commits') return this.newCommit(body);
		if (route === 'git/refs') return this.newRef(body);
		const branch = names.slice(3).join('/');
		const now = this.refs.get(branch);
		if (!now) return refused(422, 'Reference does not exist');
		if (branch === this.closed) return refused(422, 'Repository rule violations found');
		if (!body.force && !this.before(String(body.sha)).includes(now)) return refused(422, 'Update is not a fast forward');
		this.refs.set(branch, String(body.sha));
		return { status: 200, json: {} };
	}

	private read(route: string, names: string[], query: URLSearchParams): Answer {
		const last = names.at(-1)!;
		if (!route) return { status: 200, json: { default_branch: 'main' } };
		if (route.startsWith('git/ref/heads/')) {
			const sha = this.refs.get(names.slice(3).join('/'));
			return sha ? { status: 200, json: { object: { sha } } } : notThere();
		}
		if (route.startsWith('git/matching-refs/')) return { status: 200, json: [...this.refs.keys()].map((name) => ({ ref: `refs/heads/${name}` })) };
		if (route.startsWith('git/blobs/')) return this.blobs.has(last) ? { status: 200, bytes: this.blobs.get(last)! } : notThere();
		if (route.startsWith('git/trees/')) return this.trees.has(last) ? { status: 200, json: { truncated: false, tree: [...this.trees.get(last)!.values()] } } : notThere();
		if (route.startsWith('git/commits/')) {
			const commit = this.commits.get(last);
			return commit ? { status: 200, json: { tree: { sha: commit.tree }, parents: commit.parents.map((sha) => ({ sha })) } } : notThere();
		}
		if (route.startsWith('compare/')) return this.compare(...(last.split('...') as [string, string]));
		if (route !== 'commits') return notThere();
		const page = Number(query.get('page') ?? 1);
		const all = this.before(query.get('sha') ?? '').slice((page - 1) * 30, page * 30);
		return { status: 200, json: all.map((sha) => ({ sha, commit: this.commits.get(sha) })) };
	}

	private compare(a: string, b: string): Answer {
		if (!this.commits.has(a) || !this.commits.has(b)) return notThere();
		return { status: 200, json: { status: a === b ? 'identical' : this.before(b).includes(a) ? 'ahead' : this.before(a).includes(b) ? 'behind' : 'diverged' } };
	}

	private newRef(body: Body): Answer {
		const name = String(body.ref).slice('refs/heads/'.length);
		if (this.refs.has(name)) return refused(422, 'Reference already exists');
		this.refs.set(name, String(body.sha));
		return { status: 201, json: {} };
	}

	private async newTree(body: Body): Promise<Answer> {
		const items = new Map(this.trees.get(String(body.base_tree)));
		for (const { path, mode, sha, content } of body.tree as { path: string; mode: string; sha?: string | null; content?: string }[]) {
			if (sha === null) {
				if (!items.delete(path)) return refused(422, 'GitRPC::BadObjectState');
			} else if (content !== undefined) items.set(path, await this.item(path, new TextEncoder().encode(content), mode));
			else if (!this.blobs.has(sha!)) return refused(422, 'tree.sha is not a valid blob');
			else items.set(path, { path, mode, type: 'blob', sha: sha!, size: this.blobs.get(sha!)!.length });
		}
		return { status: 201, json: { sha: await this.list(items) } };
	}

	private async newCommit(body: Body): Promise<Answer> {
		const parents = body.parents as string[];
		if (!this.trees.has(String(body.tree)) || !parents.every((sha) => this.commits.has(sha))) return refused(422, 'Object does not exist');
		const author = (body.author as Made['author']) ?? { name: 'Me', email: 'me@example.com', date: String(body.date) };
		return { status: 201, json: { sha: await this.made({ tree: String(body.tree), parents, message: String(body.message), author }) } };
	}
}
