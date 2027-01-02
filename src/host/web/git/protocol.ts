// What the page and the worker say to each other about git.
import type { Trouble } from '../../../shared/git/state';

export type GitRequest =
	/** The page knows an address of a relay, or is back from it. */
	| { do: 'connect'; relay: string }
	/** The page is in front again. */
	| { do: 'wake' }
	| { do: 'signOut' }
	| { do: 'clone'; repo: string }
	| { do: 'forget' | 'changes' | 'pull' | 'push' | 'branches'; folder: string }
	| { do: 'diff'; folder: string; path: string; commit?: string }
	| { do: 'discard'; folder: string; paths: string[] }
	| { do: 'commit'; folder: string; paths: string[]; message: string }
	| { do: 'history'; folder: string; page: number }
	| { do: 'commitChanges' | 'goBack'; folder: string; commit: string }
	| { do: 'switch' | 'makeBranch'; folder: string; name: string }
	| { do: 'auto'; folder: string; on: boolean };

export type GitAnswer = { ok: true; value: unknown } | { ok: false; trouble: Trouble; message: string; paths: readonly string[] };

export interface CloneInfo {
	folder: string;
	repo: string;
	branch: string;
	/** Commits that are only here. */
	unpushed: number;
	pushedAt?: number;
	auto: boolean;
	/** Why the commits are still here, after a try. */
	waits?: Trouble;
}

export interface GitState {
	/** A relay is there. Without one the page shows nothing of git. */
	here: boolean;
	login?: string;
	/** The repositories the user opened for the editor, and until when. */
	grants: { repo: string; until: number }[];
	clones: CloneInfo[];
}

export const GIT_COMMAND = 'strdltn.web.git';
