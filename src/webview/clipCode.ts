// The code of a clip's part in the clip window: a second EditorView on the editor's own state made read-only, so it has the
// highlighting, the line numbers and the theme, and cannot change the song. The inline visuals stay with the editor
// (inlineWidgets.ts). A click goes to that place of the song.
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { el } from '../ui/dom';
import { withoutInlineWidgets } from './inlineWidgets';

export interface ClipCode {
	dispose(): void;
}

export function showClipCode(parent: HTMLElement, { state, from, to, go }: { state: EditorState; from: number; to: number; go(offset: number): void }): ClipCode {
	const body = parent.appendChild(el('div', 'clip-window-code'));
	body.title = 'Click to go to this place of the code';
	const shown = withoutInlineWidgets(state).update({
		effects: StateEffect.appendConfig.of([EditorView.editable.of(false), EditorState.readOnly.of(true)]),
		// The text can be shorter than when the clip was read: a place past its end throws.
		selection: EditorSelection.range(Math.min(from, state.doc.length), Math.min(to, state.doc.length)),
	}).state;
	const view = new EditorView({ state: shown, parent: body });
	view.dispatch({ effects: EditorView.scrollIntoView(shown.selection.main.from, { y: 'start', yMargin: 24 }) });
	body.addEventListener('click', (event) => go(view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? from));
	return { dispose: () => view.destroy() };
}
