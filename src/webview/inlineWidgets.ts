// The inline visuals (`._scope()`, `._pianoroll()`...) in a second view of the song's code. Upstream's BlockWidget
// (@strudel/codemirror 1.3.0, widget.mjs) gives every view the same canvas element, and an element is in one place at
// a time: with the canvas in sight in both views, each takes it back from the other in its mutation observer, without
// end, and the page freezes.
import type { EditorState } from '@codemirror/state';
import { addWidget } from '@strudel/codemirror';

/** The state for a second view: the same code and extensions, its inline visuals taken out. `state` keeps its own. */
export function withoutInlineWidgets(state: EditorState): EditorState {
	return state.update({ effects: addWidget.of([]) }).state;
}
