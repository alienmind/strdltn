// What the hand can do in the Strudel editor beside typing: `//` over a selection, Tab to the next view of the song, and a
// right click on selected notes or on a value to draw.
import { acceptCompletion } from '@codemirror/autocomplete';
import type { Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { type NoteWords, translateNotes } from '../shared/noteWords';
import type { FromWebview } from '../shared/protocol';
import { nextSongView } from '../shared/viewHistory';
import { type MenuEntry, showMenu } from '../ui/menu';
import { colorSquares } from './colorSquares';
import { type CodeHandHost, curveEntry } from './codeCurve';
import { noCompletionInComments } from './commentCompletion';
import { slashComment } from './slashComment';

const LABELS: Record<NoteWords, string> = { numbers: 'Notes as numbers', names: 'Numbers as notes' };

/** Tab goes on to the Arrangement, as it goes round in the views of the song. In the list of completions it takes the one picked. */
function nextViewKey(post: (message: FromWebview) => void): Extension {
	const run = (view: EditorView): boolean => {
		if (!acceptCompletion(view)) post({ type: 'strip', ask: { type: 'view', mode: nextSongView('strudel') } });
		return true;
	};
	return keymap.of([{ key: 'Tab', run }]);
}

/** Replaces each selected range that has notes to change, as one undo. */
function translate(view: EditorView, to: NoteWords): void {
	const { state } = view;
	const changed = state.changeByRange((range) => {
		const insert = translateNotes(state.sliceDoc(range.from, range.to), to);
		if (insert === undefined) return { range };
		return { changes: { from: range.from, to: range.to, insert }, range: range.extend(range.from, range.from + insert.length) };
	});
	view.dispatch(state.update(changed, { userEvent: 'input.notes', scrollIntoView: true }));
	view.focus();
}

function clipboard(view: EditorView, action: 'cut' | 'copy'): void {
	view.focus();
	document.execCommand(action);
}

async function paste(view: EditorView, say: (problem: string) => void): Promise<void> {
	try {
		const text = await navigator.clipboard.readText();
		view.focus();
		view.dispatch(view.state.replaceSelection(text), { userEvent: 'input.paste' });
	} catch {
		// The browser asks the user, who can say no.
		say('The browser does not let the page read the clipboard: paste with Ctrl+V');
	}
}

/** A right click on selected notes (their numbers, or their names) or on a value (its curve). Elsewhere the menu is the browser's own. */
function codeMenu(host: CodeHandHost): Extension {
	return EditorView.domEventHandlers({
		contextmenu(event, view) {
			const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
			const { ranges } = view.state.selection;
			if (at === null) return false;
			const inside = ranges.some((range) => !range.empty && range.from <= at && at <= range.to);
			const pieces = inside ? ranges.map((range) => view.state.sliceDoc(range.from, range.to)) : [];
			const offered = (['numbers', 'names'] as const).filter((to) => pieces.some((piece) => translateNotes(piece, to) !== undefined));
			const curve = curveEntry(view, at, host);
			if (!offered.length && !curve) return false;
			const nothing = ranges.every((range) => range.empty);
			event.preventDefault();
			const entries: MenuEntry[] = [
				...(curve ? [curve] : []),
				...offered.map((to) => ({ label: LABELS[to], run: () => translate(view, to) })),
				'separator',
				{ label: 'Cut', disabled: nothing, run: () => clipboard(view, 'cut') },
				{ label: 'Copy', disabled: nothing, run: () => clipboard(view, 'copy') },
				{ label: 'Paste', run: () => void paste(view, host.say) },
			];
			showMenu(event.clientX, event.clientY, entries);
			return true;
		},
	});
}

export function codeHand(post: (message: FromWebview) => void, host: CodeHandHost): Extension {
	return [slashComment(), noCompletionInComments(), colorSquares(), nextViewKey(post), codeMenu(host)];
}
