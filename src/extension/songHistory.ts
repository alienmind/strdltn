// The Undo and Redo of Music Controls: a text stack per song (src/shared/undo.ts), fed by every change of the song and
// stepped without taking the focus from the Browser, which VS Code's own undo command would need.
import * as vscode from 'vscode';
import { diffText } from '../shared/protocol';
import { lf, lineColumn } from '../shared/sync';
import { UndoStack } from '../shared/undo';

export class SongHistory {
	private readonly stacks = new Map<string, UndoStack>();
	/** A step of ours is being applied: its change is not a new step. */
	private applying = false;

	/** A change of a song's text. True when its stack took a new step, so the buttons may change. */
	changed(event: vscode.TextDocumentChangeEvent): boolean {
		if (this.applying) return false;
		const reason = event.reason === vscode.TextDocumentChangeReason.Undo ? 'undo' : event.reason === vscode.TextDocumentChangeReason.Redo ? 'redo' : undefined;
		return this.of(event.document).record(lf(event.document.getText()), { reason });
	}

	forget(document: vscode.TextDocument): void {
		this.stacks.delete(document.uri.toString());
	}

	/** How many Undo steps a song holds. For the integration test. */
	depth(document: vscode.TextDocument): number {
		return this.stacks.get(document.uri.toString())?.depth() ?? 0;
	}

	of(document: vscode.TextDocument): UndoStack {
		const key = document.uri.toString();
		let stack = this.stacks.get(key);
		if (!stack) {
			stack = new UndoStack();
			stack.seed(lf(document.getText()));
			this.stacks.set(key, stack);
		}
		return stack;
	}

	/** Undoes or redoes one step of a song. The text it wrote, or undefined when nothing changed. */
	async step(document: vscode.TextDocument, direction: 'undo' | 'redo'): Promise<string | undefined> {
		const stack = this.of(document);
		const target = direction === 'undo' ? stack.undo() : stack.redo();
		if (target === undefined) return undefined;
		const current = lf(document.getText());
		const change = diffText(current, target);
		if (!change) return undefined;
		const from = lineColumn(current, change.from);
		const to = lineColumn(current, change.to);
		const edit = new vscode.WorkspaceEdit();
		edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		this.applying = true;
		try {
			return (await vscode.workspace.applyEdit(edit)) ? target : undefined;
		} finally {
			this.applying = false;
		}
	}
}
