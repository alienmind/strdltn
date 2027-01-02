// The editing actions of CodeMirror that VS Code's keys reach through its commands (Ctrl+F, Ctrl+G, Ctrl+D...).
import { gotoLine, openSearchPanel, selectNextOccurrence, selectSelectionMatches } from '@codemirror/search';
import type { EditorView } from '@codemirror/view';
import type { EditorAction } from '../shared/protocol';

// openSearchPanel adds the search extension when the editor has none: upstream leaves search() out of its setup.
const RUN: Record<EditorAction, (view: EditorView) => boolean> = {
	find: openSearchPanel,
	replace: openSearchPanel,
	gotoLine,
	selectNextMatch: selectNextOccurrence,
	selectAllMatches: selectSelectionMatches,
};

/** Runs `action` in the editor, which takes the focus. The line for the log. */
export function runEditorAction(view: EditorView, action: EditorAction): string {
	view.focus();
	const ran = RUN[action](view);
	// The search panel holds the replace field too; Ctrl+H puts the cursor there.
	if (action === 'replace') view.dom.querySelector<HTMLInputElement>('.cm-search input[name=replace]')?.focus();
	return `editor action ${action}: ${ran ? 'ran' : 'did nothing'}`;
}
