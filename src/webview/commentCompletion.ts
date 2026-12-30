// No list of function names while a comment is typed. Upstream's completion answers in a comment too, and Enter takes its
// first row: `//@color blue` and Enter became `//@color absoluteOrientationX`, with the next line on the end of it.
import { closeCompletion, completionStatus } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import type { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/** Whether the cursor is in a comment, or right after what is typed of one. */
export function inComment(state: EditorState): boolean {
	return /comment/i.test(syntaxTree(state).resolveInner(state.selection.main.head, -1).name);
}

export const noCompletionInComments = () =>
	EditorView.updateListener.of(({ view, state }) => {
		// Also while the list is only asked for: it would open under the next key.
		if (completionStatus(state) !== null && inComment(state)) closeCompletion(view);
	});
