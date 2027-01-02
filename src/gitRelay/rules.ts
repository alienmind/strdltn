// What the relay lets through to GitHub for one repository, and nothing else. A body is never passed on as it came: it is
// written again from the fields that are known. So whoever speaks to the relay cannot force a branch, remove one, sign as
// somebody else or write a workflow.
import { inAddress, isBranchName, isHash, isSafePath, isWorkflow } from '../shared/git/names.ts';

export interface Author {
	name: string;
	email: string;
}

export interface Allowed {
	/** What follows `/repos/<owner>/<name>` at GitHub. */
	path: string;
	/** The file itself, not JSON about it. */
	raw?: boolean;
	/** The body is a file in JSON: too large to look into, and it can only become a file nobody points to. */
	file?: boolean;
	/** The body for GitHub, or undefined for one that is refused. */
	body?: (given: unknown) => unknown;
}

const MAX_MESSAGE = 10_000;
const MAX_ENTRIES = 1000;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const BRANCH = 'refs/heads/';

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (typeof value === 'object' && value !== null ? (value as Json) : {});

function entry(given: unknown): Json | undefined {
	const { path, mode, sha, content } = object(given);
	if (!isSafePath(path) || isWorkflow(path) || (mode !== '100644' && mode !== '100755')) return undefined;
	const about = { path, mode, type: 'blob' };
	if (typeof content === 'string' && sha === undefined) return { ...about, content };
	return content === undefined && (sha === null || isHash(sha)) ? { ...about, sha } : undefined;
}

function tree(given: unknown): unknown {
	const { base_tree, tree: entries } = object(given);
	if (!isHash(base_tree) || !Array.isArray(entries) || !entries.length || entries.length > MAX_ENTRIES) return undefined;
	const all = entries.map(entry);
	return all.every((one) => one !== undefined) ? { base_tree, tree: all } : undefined;
}

const commit = (author: Author) => (given: unknown): unknown => {
	const { message, tree: files, parents, date } = object(given);
	if (typeof message !== 'string' || !message.trim() || message.length > MAX_MESSAGE) return undefined;
	if (!isHash(files) || !Array.isArray(parents) || parents.length < 1 || parents.length > 2 || !parents.every(isHash)) return undefined;
	if (typeof date !== 'string' || !TIME.test(date)) return undefined;
	return { message, tree: files, parents, author: { ...author, date } };
};

function newBranch(given: unknown): unknown {
	const { ref, sha } = object(given);
	if (typeof ref !== 'string' || !ref.startsWith(BRANCH) || !isBranchName(ref.slice(BRANCH.length)) || !isHash(sha)) return undefined;
	return { ref, sha };
}

function moved(given: unknown): unknown {
	const { sha } = object(given);
	return isHash(sha) ? { sha, force: false } : undefined;
}

/** The branch at the end of a path, or undefined. */
function branchIn(path: string, start: string): string | undefined {
	if (!path.startsWith(start)) return undefined;
	try {
		const name = decodeURIComponent(path.slice(start.length));
		return isBranchName(name) ? inAddress(name) : undefined;
	} catch {
		// Not an address: refused as any other path that is not known.
		return undefined;
	}
}

function readable(path: string, query: URLSearchParams): Allowed | undefined {
	if (path === '') return { path: '' };
	if (path === 'git/matching-refs/heads/') return { path: '/git/matching-refs/heads/' };
	const branch = branchIn(path, 'git/ref/heads/');
	if (branch) return { path: `/git/ref/heads/${branch}` };
	const [, kind, hash] = /^git\/(commits|trees|blobs)\/([0-9a-f]{40})$/.exec(path) ?? [];
	if (kind) return { path: `/git/${kind}/${hash}${kind === 'trees' ? '?recursive=1' : ''}`, raw: kind === 'blobs' };
	if (/^compare\/[0-9a-f]{40}\.\.\.[0-9a-f]{40}$/.test(path)) return { path: `/${path}?per_page=1` };
	const [sha, page] = [query.get('sha'), Number(query.get('page') ?? 1)];
	if (path === 'commits' && isHash(sha) && Number.isInteger(page) && page > 0 && page < 10_000) return { path: `/commits?sha=${sha}&per_page=30&page=${page}` };
	return undefined;
}

/** `path`: what follows the name of the repository, without a `/` at its start. */
export function allowed(method: string, path: string, query: URLSearchParams, author: Author): Allowed | undefined {
	if (method === 'GET') return readable(path, query);
	if (method === 'POST') {
		if (path === 'git/blobs') return { path: '/git/blobs', file: true };
		if (path === 'git/trees') return { path: '/git/trees', body: tree };
		if (path === 'git/commits') return { path: '/git/commits', body: commit(author) };
		if (path === 'git/refs') return { path: '/git/refs', body: newBranch };
	}
	const branch = method === 'PATCH' ? branchIn(path, 'git/refs/heads/') : undefined;
	return branch ? { path: `/git/refs/heads/${branch}`, body: moved } : undefined;
}
