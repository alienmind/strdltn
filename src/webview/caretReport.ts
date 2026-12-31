// Where the cursor of the Strudel editor is, for the Rack of the Devices view, which follows the part under it. Sent once
// the cursor rests, not on every key.
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { FromWebview } from '../shared/protocol';

const REST_MS = 200;

export function caretReport(post: (message: FromWebview) => void): Extension {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let sent = '';
	return EditorView.updateListener.of(({ selectionSet, view }) => {
		if (!selectionSet) return;
		clearTimeout(timer);
		timer = setTimeout(() => {
			// The anchor too: a selection over several parts shows a Rack for each.
			const { head, anchor } = view.state.selection.main;
			if (`${head}:${anchor}` === sent) return;
			sent = `${head}:${anchor}`;
			post({ type: 'caret', offset: head, anchor });
		}, REST_MS);
	});
}
