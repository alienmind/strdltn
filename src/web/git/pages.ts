// The pages of git: who is signed in and which repositories are here, one clone with its changes, its history, its branches, and
// what changed in a file. All of it by taps; a message for a commit is the only thing to type.
import type { CloneInfo } from '../../host/web/git/protocol';
import type { FileDiff } from '../../shared/git/repo';
import type { PastCommit } from '../../shared/git/state';
import type { Change } from '../../shared/git/tree';
import { el } from '../../ui/dom';
import { type Dialog, openDialog } from '../dialog';
import type { Prompts } from '../prompts';
import { type Git, notPushed } from './client';
import { buttonRow, changeWord, dateOf, diffView, hourOf, row, workButton } from './parts';

const WAITS: Partial<Record<NonNullable<CloneInfo['waits']>, string>> = {
	offline: 'They go to GitHub once there is a network.',
	busy: 'GitHub did not take them. They are sent again in a minute.',
	signedOut: 'They go to GitHub once you sign in.',
	locked: 'They go to GitHub once you open the repository for the editor again.',
	blocked: 'GitHub has changes to files you are working on. Commit or discard your changes, then push.',
};
const SHOWN = 1000;

const firstLine = (message: string) => message.split('\n', 1)[0] ?? '';

export class GitPages {
	constructor(
		private readonly git: Git,
		private readonly prompts: Prompts,
	) {}

	/** A page that is drawn again with every change of the state, for as long as it is open. */
	private page(title: string, draw: (dialog: Dialog) => void): Dialog {
		const dialog = openDialog(title, 'git', () => done(), true);
		const again = () => draw(dialog);
		const done = this.git.watch(again);
		again();
		return dialog;
	}

	// ---- GitHub

	openAll(): void {
		this.page('GitHub', ({ body }) => {
			const { login, clones } = this.git.state;
			body.replaceChildren(...(clones.length ? [el('h3', undefined, 'On this device'), ...clones.map((clone) => this.cloneRow(clone))] : []), ...(login ? this.account(login) : this.signIn()));
		});
	}

	private cloneRow(clone: CloneInfo): HTMLElement {
		const waiting = clone.unpushed ? `, ${notPushed(clone.unpushed)}` : '';
		return row(clone.folder, `${clone.repo}, branch ${clone.branch}${waiting}`, () => this.openClone(clone.folder));
	}

	private signIn(): HTMLElement[] {
		return [
			el('p', undefined, 'Clone a repository of yours at GitHub into your files here, commit your songs to it, and push them back.'),
			el('p', 'detail', 'You sign in at GitHub, and choose there which repositories this editor may use. The editor never sees your key.'),
			buttonRow(workButton('Sign in with GitHub', () => this.git.toRelay(), 'plain first')),
		];
	}

	private account(login: string): HTMLElement[] {
		const { grants, clones } = this.git.state;
		const rows = grants.map(({ repo, until }) => {
			const here = clones.some((clone) => clone.repo === repo);
			return row(repo, `Open for the editor until ${hourOf(until)}`, undefined, workButton(here ? 'Clone again' : 'Clone', () => this.clone(repo), here ? 'plain' : 'plain first'));
		});
		return [
			el('h3', undefined, 'Your repositories'),
			...(rows.length ? rows : [el('p', 'detail', 'None is open for the editor right now.')]),
			buttonRow(workButton('Choose repositories...', () => this.git.toRelay(), rows.length ? 'plain' : 'plain first')),
			row(`Signed in as ${login}`, '', undefined, workButton('Sign out', () => this.signOut())),
		];
	}

	private async clone(repo: string): Promise<void> {
		const answer = await this.git.ask<string | undefined>({ do: 'clone', repo });
		if (answer?.value) this.openClone(answer.value);
	}

	private async signOut(): Promise<void> {
		const waiting = this.git.state.clones.reduce((sum, { unpushed }) => sum + unpushed, 0);
		if (waiting && !(await this.sure(`Sign out with ${notPushed(waiting)}?`, 'The commits stay on this device and go to GitHub after the next sign-in.', 'Sign out'))) return;
		const answer = await this.git.ask<boolean>({ do: 'signOut' });
		if (answer && !answer.value) void this.prompts.notice('You are signed out here, but GitHub did not end the key. End it there: Settings, Applications.', 'warning');
	}

	private sure(text: string, detail: string, yes: string): Promise<boolean> {
		return new Promise((resolve) => {
			let sure = false;
			const dialog = openDialog(text, 'question', () => resolve(sure));
			const go = workButton(yes, () => {
				sure = true;
				dialog.close();
			}, 'plain first');
			dialog.body.append(el('p', 'detail', detail), buttonRow(go, workButton('Cancel', () => dialog.close())));
			go.focus();
		});
	}

	// ---- one clone

	openClone(folder: string): void {
		const head = el('div', 'git-head');
		const list = el('div', 'git-changes');
		const form = this.commitForm(folder, list, () => load());
		const load = async () => {
			const answer = await this.git.ask<Change[]>({ do: 'changes', folder });
			if (answer) form.show(answer.value);
		};
		const dialog = this.page(folder, () => {
			const clone = this.git.clone(folder);
			if (!clone) return void queueMicrotask(() => dialog.close());
			head.replaceChildren(...this.cloneHead(clone, load));
		});
		dialog.body.append(head, list, form.root);
		void load();
	}

	private cloneHead(clone: CloneInfo, load: () => Promise<void>): HTMLElement[] {
		const { folder, repo, branch, unpushed, pushedAt, waits, auto } = clone;
		const go = (request: 'pull' | 'push') => async () => {
			await this.git.ask({ do: request, folder });
			await load();
		};
		const waiting = unpushed ? `${notPushed(unpushed)}. ${(waits && WAITS[waits]) ?? ''}` : 'Every commit is at GitHub.';
		const own = el('label', 'git-check');
		const box = own.appendChild(Object.assign(el('input'), { type: 'checkbox', checked: auto }));
		own.append('Push commits by themselves');
		box.addEventListener('change', () => void this.git.ask({ do: 'auto', folder, on: box.checked }));
		return [
			el('p', undefined, `${repo}, branch ${branch}`),
			el('p', 'detail git-waiting', `${waiting}${pushedAt ? ` Last push: ${dateOf(pushedAt)}.` : ''}`),
			buttonRow(
				workButton('Pull', go('pull')),
				workButton(unpushed ? `Push now (${unpushed})` : 'Push', go('push'), unpushed ? 'plain first' : 'plain'),
				workButton('History', () => this.openHistory(folder, load)),
				workButton('Branches', () => this.openBranches(folder, load)),
			),
			own,
		];
	}

	/** The changed files with a tick each, and the message. */
	private commitForm(folder: string, list: HTMLElement, load: () => Promise<void>): { root: HTMLElement; show(changes: Change[]): void } {
		const root = el('div', 'git-commit');
		const message = Object.assign(el('textarea', 'field'), { rows: 2, placeholder: 'What changed?' });
		const off = new Set<string>();
		let all: Change[] = [];
		const chosen = () => all.map(({ path }) => path).filter((path) => !off.has(path));
		const commit = workButton('Commit', async () => {
			if (await this.git.ask({ do: 'commit', folder, paths: chosen(), message: message.value })) message.value = '';
			await load();
		}, 'plain first git-commit-button');
		const discard = workButton('Discard...', async () => {
			const paths = chosen();
			const fresh = all.filter(({ path, kind }) => kind === 'added' && !off.has(path)).length;
			const detail = `The files go back to the newest commit.${fresh ? ` ${fresh} that are in no commit are deleted.` : ''} This cannot be undone.`;
			if (!(await this.sure(`Discard the changes in ${paths.length} files?`, detail, 'Discard'))) return;
			await this.git.ask({ do: 'discard', folder, paths });
			await load();
		});
		const ready = () => {
			for (const button of [commit, discard]) button.hidden = !chosen().length;
		};
		root.append(message, buttonRow(discard, commit));
		const line = (change: Change) => {
			const { path } = change;
			const box = Object.assign(el('input'), { type: 'checkbox', checked: !off.has(path), ariaLabel: `Commit ${path}` });
			box.addEventListener('change', () => {
				if (box.checked) off.delete(path);
				else off.add(path);
				ready();
			});
			const one = row(path, changeWord(change), () => void this.openDiff({ do: 'diff', folder, path }));
			one.prepend(box);
			return one;
		};
		const show = (changes: Change[]) => {
			all = changes;
			root.hidden = !changes.length;
			const more = changes.length - SHOWN;
			list.replaceChildren(el('h3', undefined, changes.length ? 'Changes' : 'No changes since the newest commit'), ...changes.slice(0, SHOWN).map(line), ...(more > 0 ? [el('p', 'detail', `And ${more} more.`)] : []));
			ready();
		};
		root.hidden = true;
		return { root, show };
	}

	private async openDiff(request: { do: 'diff'; folder: string; path: string; commit?: string }): Promise<void> {
		const answer = await this.git.ask<FileDiff>(request);
		if (answer) openDialog(request.path, 'git', undefined, true).body.append(diffView(answer.value));
	}

	// ---- history

	private async openHistory(folder: string, changed: () => Promise<void>): Promise<void> {
		const first = await this.git.ask<PastCommit[]>({ do: 'history', folder, page: 1 });
		if (!first) return;
		const { body } = openDialog('History', 'git', undefined, true);
		const rows = el('div');
		const add = (commits: PastCommit[]) => rows.append(...commits.map((commit) => row(firstLine(commit.message), [commit.local ? 'not pushed' : commit.author, dateOf(commit.time)].filter(Boolean).join(', '), () => void this.openCommit(folder, commit, changed))));
		let page = 1;
		const older = workButton('Older ones', async () => {
			const answer = await this.git.ask<PastCommit[]>({ do: 'history', folder, page: page + 1 });
			if (!answer) return;
			page++;
			add(answer.value);
			older.hidden = !answer.value.length;
		});
		add(first.value);
		body.append(rows, buttonRow(older));
	}

	private async openCommit(folder: string, commit: PastCommit, changed: () => Promise<void>): Promise<void> {
		const answer = await this.git.ask<Change[]>({ do: 'commitChanges', folder, commit: commit.id });
		if (!answer) return;
		const dialog = openDialog(firstLine(commit.message), 'git', undefined, true);
		const back = workButton('Go back to this commit', async () => {
			const sure = await this.sure('Go back to this commit?', 'Your files become what they were then. The later commits stay, and you can look at the change, commit it or discard it.', 'Go back');
			if (!sure || !(await this.git.ask({ do: 'goBack', folder, commit: commit.id }))) return;
			dialog.close();
			await changed();
		});
		dialog.body.append(
			el('p', 'git-message', commit.message),
			el('p', 'detail', commit.local ? `${dateOf(commit.time)}, not pushed` : `${commit.author}, ${dateOf(commit.time)}, ${commit.id.slice(0, 7)}`),
			...answer.value.slice(0, SHOWN).map((change) => row(change.path, changeWord(change), () => void this.openDiff({ do: 'diff', folder, path: change.path, commit: commit.id }))),
			buttonRow(back),
		);
	}

	// ---- branches

	private async openBranches(folder: string, changed: () => Promise<void>): Promise<void> {
		const answer = await this.git.ask<{ names: string[]; all: boolean }>({ do: 'branches', folder });
		if (!answer) return;
		const dialog = openDialog('Branches', 'git', undefined, true);
		const go = async (request: 'switch' | 'makeBranch', name: string) => {
			if (!(await this.git.ask({ do: request, folder, name }))) return;
			dialog.close();
			await changed();
		};
		const now = this.git.clone(folder)?.branch;
		dialog.body.append(
			...answer.value.names.map((name) => (name === now ? row(name, 'you are here') : row(name, '', () => void go('switch', name)))),
			...(answer.value.all ? [] : [el('p', 'detail', 'GitHub cannot be reached: these are the branches on this device.')]),
			buttonRow(
				workButton('New branch...', async () => {
					const name = (await this.prompts.line('Name of the new branch'))?.trim();
					if (name) await go('makeBranch', name);
				}),
			),
		);
	}
}
