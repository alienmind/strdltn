// The central viewport of the Strudel editor's page: the code, the Arrangement or the Session.
// The Arrangement and the Session are one `ArrangementPanel` (src/arrangement/panel.ts), fed by the host through this
// page's channel. A double click on a clip opens the popup of its code (clipPopup.ts); the clip editor of a part opens
// over all of them (clipEditorPopup.ts).
import type { EditorView } from '@codemirror/view';
import { ArrangementPanel } from '../arrangement/panel';
import type { FromArrangement, ToArrangement } from '../shared/arrangement';
import type { ToClipPopup } from '../shared/clipView';
import { readChains } from '../shared/chains';
import type { FromWebview } from '../shared/protocol';
import type { PageMode } from '../shared/viewHistory';
import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';
import { ClipEditorPopup } from './clipEditorPopup';
import { ClipPopup } from './clipPopup';

export interface ViewportOptions {
	/** The element of the code, hidden while the Arrangement or the Session shows. */
	code: HTMLElement;
	/** Where the Arrangement and the popup go: the code's parent. */
	host: HTMLElement;
	post(message: FromWebview): void;
	/** Shows the user what went wrong. */
	say(problem: string): void;
	editor(): EditorView | undefined;
	/** The saved view state of the panel (zoom, follow, folds). */
	state: { get(): unknown; set(value: unknown): void };
	/** The code was covered or shown again: nothing needs to draw under the Arrangement or the Session. */
	onMode?(mode: PageMode): void;
}

export class Viewport {
	mode: PageMode = 'strudel';
	private panel?: ArrangementPanel;
	private readonly box = el('div', 'viewport-song');
	private readonly popup: ClipPopup;
	private readonly editorPopup: ClipEditorPopup;

	constructor(private readonly options: ViewportOptions) {
		this.box.hidden = true;
		options.host.appendChild(this.box);
		this.popup = new ClipPopup(options.host, options.say);
		this.editorPopup = new ClipEditorPopup(options.host, options.post);
	}

	show(mode: PageMode): void {
		this.mode = mode;
		this.popup.close();
		const song = mode !== 'strudel';
		this.options.code.hidden = song;
		this.box.hidden = !song;
		this.options.onMode?.(mode);
		if (!song) {
			// On a touch screen the focus opens the keyboard over the code: there the first tap does.
			if (!isTouch()) this.options.editor()?.focus();
			return;
		}
		if (!this.panel) {
			this.panel = new ArrangementPanel({ root: this.box, post: (message) => this.fromPanel(message), state: this.options.state, mode });
			this.fromPanel({ type: 'ready' });
		} else this.panel.setMode(mode);
		this.panel.focus();
	}

	/** A message of the host for the Arrangement. */
	handle(message: ToArrangement): void {
		this.panel?.handle(message);
	}

	/** A message of the host for the clip editor popup. It stays open while the viewport changes mode. */
	clipEditor(message: ToClipPopup): void {
		this.editorPopup.handle(message);
	}

	/** The code at `offset`, shown in place of the Arrangement or the Session when one of them shows. */
	goTo(offset: number): void {
		const editor = this.options.editor();
		if (!editor) return;
		const away = this.mode !== 'strudel';
		if (away) this.show('strudel');
		editor.dispatch({ selection: { anchor: Math.min(offset, editor.state.doc.length) }, scrollIntoView: true });
		editor.focus();
		// The host keeps which view the page shows.
		if (away) this.options.post({ type: 'viewJump', offset });
	}

	private fromPanel(message: FromArrangement): void {
		if (message.type === 'openClip') return this.openClip(message);
		this.options.post({ type: 'arrangement', message });
	}

	/**
	 * The popup of a clip's code; a click in it goes to that place of the code. A clip of a part made by code has no
	 * notes to edit: its popup offers only the code.
	 */
	private openClip({ chain, bar, clip, generated }: Extract<FromArrangement, { type: 'openClip' }>): void {
		const editor = this.options.editor();
		if (!editor) return;
		const model = readChains(editor.state.doc.toString());
		const part = 'error' in model ? undefined : model.chains[chain];
		if (!part) return;
		this.popup.open({
			state: editor.state,
			from: part.from,
			to: part.to,
			title: generated ? `${part.name}, made by code, read-only here: click to go to the code` : `${part.name}${clip ? `, clip ${clip}` : ''}, from bar ${bar + 1}: click to go to the code`,
			go: (offset) => this.goTo(offset),
			...(generated ? {} : { editNotes: () => this.options.post({ type: 'arrangement', message: { type: 'openClip', chain, bar, ...(clip ? { clip } : {}) } }) }),
			...(generated || !clip ? {} : { samples: (samples) => this.options.post({ type: 'arrangement', message: { type: 'dropSamples', samples, chain, clip } }) }),
		});
	}
}
