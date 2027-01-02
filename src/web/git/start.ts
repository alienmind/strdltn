// Puts git into the page: a button in Files, a sign at each folder that is a clone, and "N not pushed" behind the name of the
// song. None of it is there without a relay.
import { closePages } from '../dialog';
import type { FilesView } from '../filesView';
import type { Host } from '../host';
import type { Phone } from '../phone';
import type { Prompts } from '../prompts';
import { Git, notPushed } from './client';
import { GitPages } from './pages';

interface Parts {
	host: Host;
	prompts: Prompts;
	files: FilesView;
	phone: Phone;
}

/** `back`: the user comes from the page of the relay, and goes on where they left. */
export function startGit({ host, prompts, files, phone }: Parts, back: boolean): void {
	const git = new Git(host, prompts);
	const pages = new GitPages(git, prompts);
	const button = files.button('branch', 'GitHub: clone, commit and push', () => pages.openAll());
	button.hidden = true;
	const open = (folder: string) => {
		closePages();
		pages.openClone(folder);
	};
	files.sign = (path) => {
		const clone = git.clone(path);
		if (!clone) return undefined;
		const { branch, unpushed, repo } = clone;
		return { text: unpushed ? notPushed(unpushed) : branch, title: `${repo}, branch ${branch}: changes, commits, history`, waits: unpushed > 0, open: () => open(path) };
	};
	phone.placeBar.note = (path) => {
		const clone = git.cloneOf(path);
		return clone?.unpushed ? { label: notPushed(clone.unpushed), title: `Commits of ${clone.folder} that are only on this device`, className: 'place-unpushed', run: () => open(clone.folder) } : undefined;
	};
	git.watch(() => {
		button.hidden = !git.state.here;
		files.draw();
		phone.drawPlace();
	});
	void git.start().then(() => back && git.state.here && pages.openAll());
}
