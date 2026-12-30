import { EditorState, type Extension } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/** The extensions a state was made with, the ones appended later among them. CodeMirror does not type it. */
type Configured = EditorState & { config: { base: Extension } };

/** Puts another text in the editor as its first one: its undo history starts here, so Ctrl+Z never brings the old text back. */
export function openText(mirror: { code: string; editor: EditorView }, text: string): void {
	const { base } = (mirror.editor.state as Configured).config;
	mirror.editor.setState(EditorState.create({ doc: text, extensions: base }));
	mirror.code = text;
}
