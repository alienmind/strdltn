// What is dropped on the code: items of the Browser, and audio files from the computer.
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { DROP_MIME } from '../shared/drop';
import type { FromWebview } from '../shared/protocol';
import { dragsFiles, droppedAudio, readSamples } from '../ui/audioFiles';

const placeOf = (view: EditorView, event: DragEvent) => view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head;

/**
 * Accepts items dragged from the Browser (synths, firmwares, drums, samples, snippets) onto the Strudel editor,
 * letting the host expand them into a full playable `$name:` line at the drop position. Audio files from the
 * computer become a sample of the song and a line that plays it. Internal text drags inside CodeMirror itself are left
 * to CodeMirror.
 */
export function codeDrop(post: (message: FromWebview) => void, editor: () => EditorView, say: (problem: string) => void): Extension {
	let internal = false;
	// A drag from the Browser never gets here (see the drop relay in src/extension/browser.ts):
	// the pointer coming in from outside the page is what the host matches to it.
	window.addEventListener('pointerover', (event) => {
		if (event.relatedTarget !== null || event.buttons !== 0) return;
		const view = editor();
		post({ type: 'pointerEnter', offset: view.posAtCoords({ x: event.clientX, y: event.clientY }, false) });
	});
	return EditorView.domEventHandlers({
		dragstart: () => {
			internal = true;
			return false;
		},
		dragend: () => {
			internal = false;
			return false;
		},
		dragover: (event, view) => {
			if (internal) return false;
			const types = event.dataTransfer?.types;
			if (!types || (!types.includes(DROP_MIME) && !types.includes('text/plain') && !dragsFiles(event))) return false;
			event.preventDefault();
			if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
			const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
			if (pos !== null) view.dispatch({ selection: { anchor: pos } });
			return true;
		},
		drop: (event, view) => {
			if (internal) {
				internal = false;
				return false;
			}
			const files = droppedAudio(event);
			if (files.length) {
				event.preventDefault();
				const offset = placeOf(view, event);
				readSamples(files).then((samples) => post({ type: 'dropSamples', samples, offset }), (error: Error) => say(error.message));
				return true;
			}
			const raw = event.dataTransfer?.getData(DROP_MIME);
			const text = event.dataTransfer?.getData('text/plain');
			if (!raw && !text) return false;
			event.preventDefault();
			const offset = placeOf(view, event);
			let id: string | undefined;
			let index: number | undefined;
			if (raw) {
				try {
					const parsed = JSON.parse(raw) as { id?: string; index?: number };
					id = parsed.id;
					index = parsed.index;
				} catch {
					// Fall back to text/plain + host's lastDrag.
				}
			}
			view.focus();
			post({ type: 'dropItem', id, index, text: text || undefined, offset });
			return true;
		},
	});
}
