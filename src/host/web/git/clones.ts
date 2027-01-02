// Git on the web page: the clones in the user's files, and the way to GitHub through the relay. It answers the page, and sends
// commits out by themselves once there is a network. What git does is in src/shared/git/, which knows nothing of a page.
import type { Copy } from '../../../shared/git/checkout';
import { GitHub } from '../../../shared/git/github';
import { isRepoName, isSafePath } from '../../../shared/git/names';
import { Relay, type SignedIn } from '../../../shared/git/relayLine';
import { branchNames, changes, commit, commitChanges, commitDiff, discard, fileDiff, fill, goBack, history, look, makeBranch, newState, switchTo } from '../../../shared/git/repo';
import { type Met, pull, push } from '../../../shared/git/send';
import { GitError, type RepoState, type Trouble, unpushed, type Work } from '../../../shared/git/state';
import { documents } from '../documents';
import { files, ROOT } from '../files';
import { notices, say } from '../notices';
import { here } from '../project';
import { post } from '../shell';
import { window } from '../window';
import type { CloneInfo, GitAnswer, GitRequest } from './protocol';
import { CloneStore } from './store';

/** Two tabs of the page work on the same clones. */
const LOCK = 'strdltn-git';
const AGAIN_MS = 60_000;
/** Asked before so much is fetched. */
const LARGE = 50_000_000;
const SAY_MS = 8000;

type Of<K extends GitRequest['do']> = Extract<GitRequest, { do: K }>;
type Task = Parameters<Parameters<typeof notices.during>[1]>[0];

const rootOf = (folder: string) => `${ROOT}/${folder}`;
const inside = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

const workIn = (folder: string): Work => {
	const root = `${rootOf(folder)}/`;
	return {
		list: () => files.paths().filter((path) => path.startsWith(root)).map((path) => {
			const { size, mtime } = files.facts(path)!;
			return { path: path.slice(root.length), size, written: mtime };
		}),
		read: (path) => files.read(root + path),
		write: (path, bytes) => files.write(root + path, bytes),
		remove: async (path) => {
			window.closeBelow(here(root + path));
			await files.remove(root + path);
		},
	};
};

/** What a pull or a push met, in words. Nothing to say about what was expected. */
function told(met: Met, repo: string): string | undefined {
	if (met.kind === 'pulled') return `${repo}: ${met.files} files came from GitHub.`;
	if (met.kind === 'joined') return `${repo}: ${met.files} files came from GitHub and were put together with your commits.`;
	return undefined;
}

function apartText({ branch, from, paths }: Extract<Met, { kind: 'apart' }>, repo: string): string {
	const what = paths.length ? `The same files changed at GitHub and here: ${paths.slice(0, 5).join(', ')}${paths.length > 5 ? '...' : ''}.` : `The history of ${from} was written again at GitHub.`;
	return `${repo}: ${what} Nothing was overwritten: your commits are on a branch of their own, ${branch}, which you are on now. ${from} is as it is at GitHub. Join the two there with a pull request.`;
}

class Clones {
	private readonly store = new CloneStore();
	private relay: Relay | undefined;
	private user: SignedIn | undefined;
	private all: RepoState[] = [];
	private readonly waits = new Map<string, Trouble>();
	private again: ReturnType<typeof setTimeout> | undefined;
	private readonly run: { [K in GitRequest['do']]: (request: Of<K>) => Promise<unknown> } = {
		connect: ({ relay }) => this.connect(relay),
		wake: () => this.wake(),
		signOut: () => this.signOut(),
		clone: ({ repo }) => this.clone(repo),
		forget: ({ folder }) => this.forget(folder),
		changes: ({ folder }) => this.on(folder, changes),
		diff: ({ folder, path, commit: id }) => this.on(folder, (copy) => (id ? commitDiff(copy, id, path) : fileDiff(copy, path))),
		discard: ({ folder, paths }) => this.on(folder, (copy) => discard(copy, paths)),
		commit: ({ folder, paths, message }) => this.commit(folder, paths, message),
		pull: ({ folder }) => this.tell(folder, 'Getting', pull),
		push: ({ folder }) => this.tell(folder, 'Pushing', push),
		history: ({ folder, page }) => this.on(folder, (copy) => history(copy, page)),
		commitChanges: ({ folder, commit: id }) => this.on(folder, (copy) => commitChanges(copy, id)),
		goBack: ({ folder, commit: id }) => this.during(folder, 'Going back', (copy) => goBack(copy, id)),
		branches: ({ folder }) => this.on(folder, branchNames),
		switch: ({ folder, name }) => this.during(folder, `Going to ${name}`, (copy) => switchTo(copy, name)),
		makeBranch: ({ folder, name }) => this.on(folder, (copy) => makeBranch(copy, name)),
		auto: ({ folder, on }) => this.setAuto(folder, on),
	};

	constructor() {
		documents.onMove(({ from, to }) => void this.moved(from.path, to.path));
		globalThis.addEventListener('online', () => void this.outbox());
	}

	async answer(request: GitRequest): Promise<GitAnswer> {
		try {
			const value = await (this.run[request.do] as (request: GitRequest) => Promise<unknown>)(request);
			return { ok: true, value };
		} catch (error) {
			const { trouble, message, paths } = error instanceof GitError ? error : new GitError('refused', (error as Error).message);
			// What the relay refuses says something new about the session.
			if (trouble === 'signedOut' || trouble === 'locked') await this.askSession().catch(() => undefined);
			return { ok: false, trouble, message, paths };
		} finally {
			this.send();
		}
	}

	// ---- the relay and who is signed in

	private async connect(address: string): Promise<void> {
		const relay = new Relay(address);
		const known = (await this.store.relay()) === address;
		// Without a network the answer of the last visit holds: commits are made all the same.
		const there = await relay.there().catch(() => known);
		if (!there) return;
		this.relay = relay;
		if (!known) await this.store.keepRelay(address);
		await this.reload();
		this.send();
		await this.askSession();
		void this.outbox();
	}

	private async askSession(): Promise<void> {
		this.user = await this.relay?.session();
	}

	private async wake(): Promise<void> {
		if (!this.relay) return;
		await this.reload();
		await this.outbox();
	}

	private async signOut(): Promise<boolean> {
		if (!this.relay) return true;
		const ended = await this.relay.signOut();
		this.user = undefined;
		return ended;
	}

	private github(repo: string): GitHub {
		if (!this.relay) throw new GitError('offline', 'GitHub cannot be reached right now.');
		return new GitHub(this.relay.line(repo));
	}

	// ---- the clones

	private async reload(): Promise<void> {
		this.all = await this.store.all();
	}

	private find(folder: string): RepoState {
		const state = this.all.find((one) => one.folder === folder);
		if (!state) throw new GitError('missing', `${folder} is not a clone.`);
		return state;
	}

	/** One thing at a time, also among the tabs, on the state as it is then and with every song written. */
	private alone<T>(work: () => Promise<T>): Promise<T> {
		return navigator.locks.request(LOCK, async () => {
			await documents.saveAll();
			await this.reload();
			return work();
		});
	}

	private copyOf(state: RepoState, task?: Task): Copy {
		const report = (text: string) => {
			if (task?.cancelled) throw new GitError('stopped', 'Stopped.');
			task?.report(text);
		};
		return { state, work: workIn(state.folder), blobs: this.store.blobs(state), github: this.github(state.repo), save: () => this.store.save(state), now: () => Date.now(), report };
	}

	private on<T>(folder: string, work: (copy: Copy) => Promise<T>, task?: Task): Promise<T> {
		return this.alone(() => work(this.copyOf(this.find(folder), task)));
	}

	private during<T>(folder: string, title: string, work: (copy: Copy) => Promise<T>): Promise<T> {
		return notices.during({ title, cancellable: true }, (task) => this.on(folder, work, task));
	}

	private async tell(folder: string, title: string, work: (copy: Copy) => Promise<Met>): Promise<Met> {
		const met = await this.during(folder, title, work);
		this.waits.delete(this.find(folder).id);
		this.sayMet(met, folder);
		return met;
	}

	private sayMet(met: Met, folder: string): void {
		const text = told(met, folder);
		if (text) say(text, SAY_MS);
		if (met.kind === 'apart') void notices.warn(apartText(met, folder));
	}

	private async clone(repo: string): Promise<string | undefined> {
		if (!isRepoName(repo)) throw new GitError('refused', 'This is not the name of a repository.');
		const github = this.github(repo);
		const found = await look(github);
		const { usage = 0, quota = Number.POSITIVE_INFINITY } = (await navigator.storage?.estimate?.()) ?? {};
		if (found.bytes > quota - usage) throw new GitError('refused', `${repo} needs ${megabytes(found.bytes)}, and the browser has ${megabytes(quota - usage)} left for this page.`);
		if (found.bytes > LARGE && !(await notices.confirm({ text: `Clone ${repo}?`, detail: `${found.files} files, ${megabytes(found.bytes)}.` }, 'Clone'))) return undefined;
		return notices.during({ title: `Cloning ${repo}`, cancellable: true }, (task) =>
			this.alone(async () => {
				const folder = this.freeFolder(repo.split('/')[1]!);
				const copy = this.copyOf(newState(folder, repo, found), task);
				try {
					await fill(copy);
					// Reads every file once, so that the first look at the changes is quick.
					await changes(copy);
					await copy.save();
				} catch (error) {
					if (files.facts(rootOf(folder))) await files.remove(rootOf(folder));
					await this.store.drop(copy.state);
					throw error;
				}
				await this.reload();
				return folder;
			}),
		);
	}

	private freeFolder(name: string): string {
		// A name with a dot in front would be hidden, and `.strdltn` is the tool's own.
		const start = name.replace(/^\.+/, '') || 'repository';
		for (let i = 1; ; i++) {
			const folder = i > 1 ? `${start} ${i}` : start;
			if (isSafePath(folder) && !files.facts(rootOf(folder))) return folder;
		}
	}

	/** The files stay. */
	private forget(folder: string): Promise<void> {
		return this.alone(async () => {
			await this.store.drop(this.find(folder));
			await this.reload();
		});
	}

	private async commit(folder: string, paths: readonly string[], message: string): Promise<void> {
		await this.on(folder, (copy) => commit(copy, paths, message));
		await this.reload();
		if (this.find(folder).auto) void this.outbox();
	}

	private async setAuto(folder: string, on: boolean): Promise<void> {
		await this.on(folder, async ({ state, save }) => {
			state.auto = on;
			await save();
		});
		if (on) void this.outbox();
	}

	// ---- the folders, as the user moves and removes them

	private async moved(from: string, to: string): Promise<void> {
		if (!this.all.some(({ folder }) => inside(rootOf(folder), from))) return;
		await this.alone(async () => {
			for (const state of this.all) {
				const root = rootOf(state.folder);
				if (!inside(root, from)) continue;
				state.folder = (to + root.slice(from.length)).slice(ROOT.length + 1);
				await this.store.save(state);
			}
		});
		this.send();
	}

	unpushedBelow(path: string): number {
		return this.all.filter(({ folder }) => inside(rootOf(folder), path)).reduce((sum, state) => sum + unpushed(state), 0);
	}

	/** A folder was deleted, and its clone with it. */
	async removed(path: string): Promise<void> {
		const gone = this.all.filter(({ folder }) => inside(rootOf(folder), path));
		if (!gone.length) return;
		await this.alone(async () => {
			for (const state of gone) await this.store.drop(state);
			await this.reload();
		});
		this.send();
	}

	// ---- the outbox

	/** Sends what can go. What cannot stays, and the page says what it waits for. */
	private async outbox(): Promise<void> {
		clearTimeout(this.again);
		if (!this.relay) return;
		const waiting = this.all.filter((state) => state.auto && unpushed(state));
		for (const { folder, id } of waiting) {
			try {
				this.sayMet(await this.on(folder, push), folder);
				this.waits.delete(id);
			} catch (error) {
				const trouble = error instanceof GitError ? error.trouble : 'refused';
				this.waits.set(id, trouble);
				// With no network at all, its return says when.
				if ((trouble === 'offline' || trouble === 'busy') && navigator.onLine) this.again = setTimeout(() => void this.outbox(), AGAIN_MS);
				else if (trouble === 'signedOut' || trouble === 'locked') await this.askSession().catch(() => undefined);
				else if (trouble !== 'offline') console.warn(`strdltn: ${folder} was not pushed: ${(error as Error).message}`);
			}
		}
		await this.reload();
		this.send();
	}

	private info(state: RepoState): CloneInfo {
		const waits = this.waits.get(state.id);
		const count = unpushed(state);
		return {
			folder: state.folder,
			repo: state.repo,
			branch: state.branch,
			unpushed: count,
			auto: state.auto,
			...(state.pushedAt ? { pushedAt: state.pushedAt } : {}),
			...(waits && count ? { waits } : {}),
		};
	}

	private send(): void {
		post({ type: 'git', state: { here: !!this.relay, grants: this.user?.grants ?? [], clones: this.all.map((state) => this.info(state)), ...(this.user ? { login: this.user.login } : {}) } });
	}
}

export const clones = new Clones();
