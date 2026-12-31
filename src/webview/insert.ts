// An insert of the Browser into the Strudel editor: at its cursor, or as a part of its own (src/shared/newPart.ts).
import type { EditorView } from '@codemirror/view';
import { type Inserted, insertPlan } from '../shared/newPart';

/** Writes it and returns the part that holds it now, or undefined for one typed at the cursor. */
export function insertCode(editor: EditorView, what: Inserted): string | undefined {
	const { state } = editor;
	const { from, to } = state.selection.main;
	const { edits, part } = insertPlan(state.doc.toString(), from, to, what);
	const [only] = edits;
	if (only && edits.length === 1 && only.from === from && only.to === to) {
		editor.dispatch(state.replaceSelection(only.insert));
	} else {
		// Behind what was typed at the cursor, or behind the last edit where nothing was.
		const primary = edits.find((edit) => edit.from === from && edit.to === to) ?? edits.at(-1);
		const before = edits.filter((edit) => edit !== primary && edit.to <= (primary?.from ?? from)).reduce((sum, edit) => sum + edit.insert.length - (edit.to - edit.from), 0);
		const typed = primary?.insert.trimEnd().length ?? 0;
		editor.dispatch({ changes: edits, selection: { anchor: (primary?.from ?? from) + before + typed }, userEvent: 'input', scrollIntoView: true });
	}
	if (!what.covered) editor.focus();
	return part;
}
