// The Undo and Redo of Music Controls: a text stack per song (src/shared/undo.ts), fed by every change of the song and
// stepped without taking the focus from the Browser, which VS Code's own undo command would need.
import type { Song, SongChange } from '#host';
import { diffText } from '../shared/protocol';
import { UndoStack } from '../shared/undo';

export class SongHistory {
	private readonly stacks = new Map<string, UndoStack>();
	/** A step of ours is being applied: its change is not a new step. */
	private applying = false;

	/** A change of a song's text. True when its stack took a new step, so the buttons may change. */
	changed(event: SongChange): boolean {
		if (this.applying) return false;
		return this.of(event.song).record(event.song.text, { reason: event.by });
	}

	forget(document: Song): void {
		this.stacks.delete(document.key);
	}

	/** How many Undo steps a song holds. For the integration test. */
	depth(document: Song): number {
		return this.stacks.get(document.key)?.depth() ?? 0;
	}

	of(document: Song): UndoStack {
		const key = document.key;
		let stack = this.stacks.get(key);
		if (!stack) {
			stack = new UndoStack();
			stack.seed(document.text);
			this.stacks.set(key, stack);
		}
		return stack;
	}

	/** Undoes or redoes one step of a song. The text it wrote, or undefined when nothing changed. */
	async step(document: Song, direction: 'undo' | 'redo'): Promise<string | undefined> {
		const stack = this.of(document);
		const target = direction === 'undo' ? stack.undo() : stack.redo();
		if (target === undefined) return undefined;
		const current = document.text;
		const change = diffText(current, target);
		if (!change) return undefined;
		this.applying = true;
		try {
			return (await document.edit([change])) ? target : undefined;
		} finally {
			this.applying = false;
		}
	}
}
