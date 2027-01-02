// Which names of a repository are taken: a path becomes a file in the browser's storage and a part of an address, so what
// a repository or the page says is checked first. Used on both sides of the line to GitHub.

const HASH = /^[0-9a-f]{40}$/;
/** A name of an owner and of a repository at GitHub. */
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const MAX_PATH = 1000;
/** Of a commit. */
export const MAX_MESSAGE = 10_000;
const hasControl = (text: string): boolean => [...text].some((char) => char < ' ' || char === '\u007f');

export const isHash = (value: unknown): value is string => typeof value === 'string' && HASH.test(value);

export const isRepoName = (value: unknown): value is string => typeof value === 'string' && REPO.test(value) && !/\/\.{1,2}$/.test(value);

/** A path that stays in its folder on every system, and is no part of git's own folder. */
export function isSafePath(path: unknown): path is string {
	if (typeof path !== 'string' || !path || path.length > MAX_PATH || path.includes('\\') || hasControl(path)) return false;
	return path.split('/').every((name) => name !== '' && name !== '.' && name !== '..' && name !== '__proto__' && name.toLowerCase() !== '.git');
}

/** GitHub runs what is in there, so a song may never write it. */
export const isWorkflow = (path: string): boolean => path.toLowerCase().startsWith('.github/workflows');

/** The names git allows, without the rare ones. */
export function isBranchName(name: unknown): name is string {
	if (typeof name !== 'string' || !name || name.length > 200 || hasControl(name) || /[ ~^:?*[\\]|\.\.|@\{/.test(name)) return false;
	return name !== '@' && !name.startsWith('-') && name.split('/').every((part) => part !== '' && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock'));
}

/** A branch name as an address takes it: its `/` stay. */
export const inAddress = (name: string): string => name.split('/').map(encodeURIComponent).join('/');
