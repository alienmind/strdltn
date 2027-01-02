// Git as the page sees it: what the worker says of the clones, and the requests to it. Without a relay that has its settings,
// `here` stays false and nothing of git is shown.
import { type CloneInfo, GIT_COMMAND, type GitAnswer, type GitRequest, type GitState } from '../../host/web/git/protocol';
import type { Host } from '../host';
import type { Prompts } from '../prompts';

/** The server of the page, or its build, says where the relay is. */
const addressOf = (): string | undefined => document.querySelector<HTMLMetaElement>('meta[name=git-relay]')?.content || undefined;

const named = (paths: readonly string[]): string => (paths.length ? ` ${paths.slice(0, 6).join(', ')}${paths.length > 6 ? ` and ${paths.length - 6} more` : ''}.` : '');

export class Git {
	state: GitState = { here: false, grants: [], clones: [] };
	private readonly listeners = new Set<() => void>();

	constructor(
		private readonly host: Host,
		private readonly prompts: Prompts,
	) {
		host.on('git', ({ state }) => {
			this.state = state;
			for (const listener of this.listeners) listener();
		});
	}

	/** The function it gives back ends it. */
	watch(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Once the host runs. Resolves when it is known whether there is git. */
	async start(): Promise<void> {
		const relay = addressOf();
		if (!relay) return;
		document.addEventListener('visibilitychange', () => !document.hidden && this.state.here && void this.send({ do: 'wake' }));
		await this.send({ do: 'connect', relay });
	}

	private async send(request: GitRequest): Promise<GitAnswer> {
		return (await this.host.ask(GIT_COMMAND, request)) as GitAnswer;
	}

	/** Undefined when it did not work, which the user was told then. */
	async ask<T = unknown>(request: GitRequest): Promise<{ value: T } | undefined> {
		const answer = await this.send(request);
		if (answer.ok) return { value: answer.value as T };
		const { trouble, message, paths } = answer;
		if (trouble === 'stopped') return undefined;
		const way = trouble === 'signedOut' ? 'Sign in' : trouble === 'locked' ? 'Open it for the editor' : undefined;
		void this.prompts.notice(message + named(paths), 'warning', way ? [way] : []).then((yes) => {
			const repo = 'folder' in request ? this.clone(request.folder)?.repo : 'repo' in request ? request.repo : undefined;
			if (yes === 0 && way) void this.toRelay(repo);
		});
		return undefined;
	}

	clone(folder: string): CloneInfo | undefined {
		return this.state.clones.find((one) => one.folder === folder);
	}

	/** The clone a file is in. */
	cloneOf(path: string | undefined): CloneInfo | undefined {
		return path === undefined ? undefined : this.state.clones.find(({ folder }) => path === folder || path.startsWith(`${folder}/`));
	}

	/**
	 * The page where the user signs in and says which repositories the editor may use. It takes the place of this one: an
	 * installed page on a phone may give another window its own cookies. Every song is written first.
	 */
	async toRelay(repo?: string): Promise<void> {
		const relay = addressOf();
		if (!relay) return;
		await this.host.ask('strdltn.web.saveAll');
		location.assign(`${relay}/repos?${new URLSearchParams({ back: location.origin, ...(repo ? { repo } : {}) })}`);
	}
}

export const notPushed = (count: number): string => `${count} not pushed`;
