// Commenting lines by typing `//` over a selection, in the Strudel editor.
import { type EditorSelection, Prec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { toggleComment } from '../shared/comment';

/**
 * `//` typed over a selection comments the selected lines, and the same keys again take
 * the comment off (the rule is `toggleComment` in src/shared/comment.ts). The first `/`
 * waits for the second: any other key, or a pause of half a second, types the `/` as usual,
 * over the selection. Without a selection `/` is an ordinary key.
 */
export function slashComment() {
	let pending: { selection: EditorSelection; timer: ReturnType<typeof setTimeout> } | undefined;
	const typeSlash = (view: EditorView, after = '') => view.dispatch(view.state.replaceSelection(`/${after}`));
	return Prec.highest(
		EditorView.inputHandler.of((view, _from, _to, text) => {
			const { selection } = view.state;
			if (pending) {
				const waiting = pending;
				pending = undefined;
				clearTimeout(waiting.timer);
				if (!waiting.selection.eq(selection)) return false;
				if (text !== '/') {
					typeSlash(view, text);
					return true;
				}
				const doc = view.state.doc.toString();
				const seen = new Set<number>();
				const changes = selection.ranges
					.flatMap((range) => toggleComment(doc, range.from, range.to))
					// Two ranges on one line would edit it twice.
					.filter((edit) => !seen.has(edit.at) && seen.add(edit.at))
					.sort((a, b) => a.at - b.at)
					.map((edit) => ({ from: edit.at, to: edit.at + edit.remove, insert: edit.insert }));
				if (changes.length) view.dispatch({ changes, userEvent: 'input.comment' });
				return true;
			}
			if (text !== '/' || selection.ranges.every((range) => range.empty)) return false;
			pending = {
				selection,
				// Half a second: a whole second was too slow for a plain slash.
				timer: setTimeout(() => {
					// Typed once and left: it was a plain slash. Unless the selection moved since.
					if (pending?.selection.eq(view.state.selection)) typeSlash(view);
					pending = undefined;
				}, 500),
			};
			return true;
		}),
	);
}
