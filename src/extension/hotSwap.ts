import * as vscode from 'vscode';
import type { CatalogItem } from '../shared/catalog';
import { currentItem, swapCandidates, swapEdits, swapLabel, swapTexts, swapTokenAt, type SwapToken } from '../shared/hotSwap';
import { lf, lineColumn } from '../shared/sync';

/** What the Browser shows while a hot-swap is locked. */
export interface HotSwapView {
	kind: SwapToken['kind'];
	/** The name the swap started from: `bd`, or the bank. */
	label: string;
	ids: string[];
	current?: string;
}

export interface HotSwapActions {
	/** Every item of the Browser. */
	items(): CatalogItem[];
	/** Evaluates the song again where it plays, so the new sound is heard at once. */
	evaluate(document: vscode.TextDocument): void;
	/** The undo group of Music Controls on or off (MixerView.undoGroup). */
	undoGroup(document: vscode.TextDocument, on: boolean): void;
	undoDepth(document: vscode.TextDocument): number;
	/** The Browser shows the lock, or (undefined) goes back to what it showed. */
	show(view: HotSwapView | undefined): void;
}

interface Lock {
	document: vscode.TextDocument;
	/** The token as it is in the document now: its offsets move with each step. */
	token: SwapToken;
	/** The names before the first step, for Escape. */
	original: { word?: string; bank?: string };
	candidates: CatalogItem[];
	index: number;
	steps: number;
}

/**
 * The sound hot-swap (UX-4), as Ableton Live's hot-swap: the Browser locks to the sound under the cursor, Up and Down
 * write the next sound of the same kind in its place while the song plays, Enter keeps it, Escape puts the original
 * back. Each step is a WorkspaceEdit of the token only, so both editors follow, and the song is evaluated again. The
 * steps are one undo group of Music Controls; Escape leaves no step there. VS Code's own undo of the document still
 * holds one step per swap: an extension cannot merge or drop the undo stops of a WorkspaceEdit (expected, not measured).
 */
export class HotSwap {
	private lock?: Lock;
	/** The song of the last lock, so the state after Enter or Escape still says its Undo depth and line. */
	private last?: { document: vscode.TextDocument; at: number };
	/** One step at a time: a held key sends steps faster than an edit lands. */
	private queue: Promise<unknown> = Promise.resolve();

	constructor(
		private readonly output: vscode.OutputChannel,
		private readonly actions: HotSwapActions,
	) {}

	get active(): boolean {
		return !!this.lock;
	}

	/** Locks to the token at `offset` (an offset of the `\n` text). False, with a message, when there is none. */
	async start(document: vscode.TextDocument, offset: number): Promise<boolean> {
		if (this.lock) await this.end(true);
		const code = lf(document.getText());
		const token = swapTokenAt(code, offset);
		if (!token) {
			void vscode.window.showInformationMessage('strdltn: put the cursor on a sound of s("...") or on .bank("...") to hot-swap it.');
			return false;
		}
		const items = this.actions.items();
		const candidates = swapCandidates(items, token);
		if (!candidates.length) {
			void vscode.window.showInformationMessage(`strdltn: the Browser has no sounds of the same kind as "${swapLabel(token)}" yet. Play the song once so the engine lists its sounds.`);
			return false;
		}
		const current = currentItem(items, token);
		this.lock = {
			document,
			token,
			original: { word: token.word?.text, bank: token.bank?.text },
			candidates,
			index: candidates.findIndex((item) => item.id === current?.id),
			steps: 0,
		};
		this.actions.undoGroup(document, true);
		this.output.appendLine(`hot-swap: ${swapLabel(token)} (${token.kind}), ${candidates.length} sounds`);
		this.publish();
		return true;
	}

	/** Up (-1) or Down (+1) in the list. Stops at its ends. */
	step(delta: number): Promise<void> {
		return this.serial(async () => {
			const lock = this.lock;
			if (!lock) return;
			const next = Math.max(0, Math.min(lock.candidates.length - 1, (lock.index < 0 ? (delta > 0 ? -1 : 0) : lock.index) + delta));
			if (next === lock.index) return;
			await this.put(lock, next);
		});
	}

	/** A click on a row of the list. */
	pick(id: string): Promise<void> {
		return this.serial(async () => {
			const lock = this.lock;
			const index = lock?.candidates.findIndex((item) => item.id === id) ?? -1;
			if (lock && index >= 0 && index !== lock.index) await this.put(lock, index);
		});
	}

	/** Enter (`keep`) or Escape. Escape writes the names the swap started from. */
	end(keep: boolean): Promise<void> {
		return this.serial(async () => {
			const lock = this.lock;
			if (!lock) return;
			if (!keep && lock.steps) await this.write(lock, lock.original);
			// The last edit's change event comes in before the group ends (one tick), so it is part of the group.
			await new Promise((resolve) => setTimeout(resolve, 50));
			this.actions.undoGroup(lock.document, false);
			this.lock = undefined;
			this.last = { document: lock.document, at: lock.token.word?.from ?? lock.token.bank?.from ?? 0 };
			this.output.appendLine(`hot-swap: ${keep ? 'kept' : 'reverted to'} ${swapLabel(lock.token)}`);
			this.actions.show(undefined);
		});
	}

	/** What the lock is now, as plain data for the integration test. */
	state(): {
		active: boolean;
		kind?: string;
		label?: string;
		word?: string;
		bank?: string;
		original?: { word?: string; bank?: string };
		candidates?: number;
		index?: number;
		current?: string;
		line?: string;
		steps?: number;
		undoDepth?: number;
	} {
		const lock = this.lock;
		if (!lock) {
			if (!this.last) return { active: false };
			return { active: false, line: lineAt(lf(this.last.document.getText()), this.last.at), undoDepth: this.actions.undoDepth(this.last.document) };
		}
		const code = lf(lock.document.getText());
		const at = lock.token.word?.from ?? lock.token.bank?.from ?? 0;
		return {
			active: true,
			kind: lock.token.kind,
			label: swapLabel(lock.token),
			word: lock.token.word?.text,
			bank: lock.token.bank?.text,
			original: lock.original,
			candidates: lock.candidates.length,
			index: lock.index,
			current: lock.candidates[lock.index]?.id,
			line: lineAt(code, at),
			steps: lock.steps,
			undoDepth: this.actions.undoDepth(lock.document),
		};
	}

	private serial(run: () => Promise<void>): Promise<void> {
		const next = this.queue.then(run, run);
		this.queue = next.catch((error: Error) => this.output.appendLine(`hot-swap: ${error.message}`));
		return next;
	}

	private async put(lock: Lock, index: number): Promise<void> {
		const item = lock.candidates[index];
		if (!item) return;
		if (!(await this.write(lock, swapTexts(lock.token, item)))) return;
		lock.index = index;
		lock.steps++;
		this.publish();
	}

	/** Writes the names into the token's place. False (and the lock kept as it is) when the text there changed by hand. */
	private async write(lock: Lock, texts: { word?: string; bank?: string }): Promise<boolean> {
		const code = lf(lock.document.getText());
		const still = (span?: { from: number; to: number; text: string }) => !span || code.slice(span.from, span.to) === span.text;
		if (!still(lock.token.word) || !still(lock.token.bank)) {
			void vscode.window.showInformationMessage('strdltn: the sound was changed by hand, so the hot-swap stopped there.');
			this.lock = undefined;
			this.actions.undoGroup(lock.document, false);
			this.actions.show(undefined);
			return false;
		}
		const { edits, token } = swapEdits(lock.token, texts);
		if (!edits.length) return true;
		const edit = new vscode.WorkspaceEdit();
		for (const e of edits) {
			const from = lineColumn(code, e.from);
			const to = lineColumn(code, e.to);
			edit.replace(lock.document.uri, new vscode.Range(from.line, from.character, to.line, to.character), e.insert);
		}
		if (!(await vscode.workspace.applyEdit(edit))) return false;
		lock.token = token;
		this.actions.evaluate(lock.document);
		return true;
	}

	private publish(): void {
		const lock = this.lock;
		if (!lock) return this.actions.show(undefined);
		const label = (lock.token.kind === 'bank' ? lock.original.bank : lock.original.word) ?? '';
		this.actions.show({ kind: lock.token.kind, label, ids: lock.candidates.map((item) => item.id), current: lock.candidates[lock.index]?.id });
	}
}

/** The text of the line that holds `at`. */
function lineAt(code: string, at: number): string {
	const start = code.lastIndexOf('\n', at - 1) + 1;
	const end = code.indexOf('\n', at);
	return code.slice(start, end < 0 ? code.length : end);
}
