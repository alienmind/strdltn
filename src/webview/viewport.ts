// The central viewport of the Strudel editor's page: the code, the Arrangement or the Session (step 9 of the redesign).
// The Arrangement and the Session are the same `ArrangementPanel` the bottom-panel views mount, fed by the host through
// this page's channel. A double click on a clip opens the popup of its code (clipPopup.ts) in place of the clip editor.
import type { EditorView } from '@codemirror/view';
import { ArrangementPanel } from '../arrangement/panel';
import type { FromArrangement, ToArrangement } from '../shared/arrangement';
import { readChains } from '../shared/chains';
import type { FromWebview } from '../shared/protocol';
import type { PageMode } from '../shared/viewHistory';
import { el } from '../ui/dom';
import { ClipPopup } from './clipPopup';

export interface ViewportOptions {
	/** The element of the code, hidden while the Arrangement or the Session shows. */
	code: HTMLElement;
	/** Where the Arrangement and the popup go: the code's parent. */
	host: HTMLElement;
	post(message: FromWebview): void;
	editor(): EditorView | undefined;
	/** The saved view state of the panel (zoom, follow, folds). */
	state: { get(): unknown; set(value: unknown): void };
}

export class Viewport {
	mode: PageMode = 'strudel';
	private panel?: ArrangementPanel;
	private readonly box = el('div', 'viewport-song');
	private readonly popup: ClipPopup;

	constructor(private readonly options: ViewportOptions) {
		this.box.hidden = true;
		options.host.appendChild(this.box);
		this.popup = new ClipPopup(options.host);
	}

	show(mode: PageMode): void {
		this.mode = mode;
		this.popup.close();
		const song = mode !== 'strudel';
		this.options.code.hidden = song;
		this.box.hidden = !song;
		if (!song) {
			this.options.editor()?.focus();
			return;
		}
		if (!this.panel) {
			this.panel = new ArrangementPanel({ root: this.box, post: (message) => this.fromPanel(message), state: this.options.state, mode });
			this.fromPanel({ type: 'ready' });
		} else this.panel.setMode(mode);
		this.panel.element.focus();
	}

	/** A message of the host for the Arrangement. */
	handle(message: ToArrangement): void {
		this.panel?.handle(message);
	}

	private fromPanel(message: FromArrangement): void {
		if (message.type === 'openClip') return this.openClip(message.chain, message.bar, message.clip);
		this.options.post({ type: 'arrangement', message });
	}

	/** The popup of a clip's code; a click in it goes to that place of the code. */
	private openClip(chain: number, bar: number, clip: string | undefined): void {
		const editor = this.options.editor();
		if (!editor) return;
		const model = readChains(editor.state.doc.toString());
		const part = 'error' in model ? undefined : model.chains[chain];
		if (!part) return;
		this.popup.open({
			state: editor.state,
			from: part.from,
			to: part.to,
			title: `${part.name}${clip ? `, clip ${clip}` : ''}, from bar ${bar + 1}: click to go to the code`,
			go: (offset) => {
				this.show('strudel');
				editor.dispatch({ selection: { anchor: offset }, scrollIntoView: true });
				this.options.post({ type: 'viewJump', offset });
			},
			editNotes: () => this.options.post({ type: 'arrangement', message: { type: 'openClip', chain, bar, ...(clip ? { clip } : {}) } }),
		});
	}
}
