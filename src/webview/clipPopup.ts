// The popup of a clip's code: a double click on a clip in the Arrangement or the Session shows the part's lines, with
// the highlighting, the line numbers and the theme of the Strudel editor, over the viewport. A click in it goes to that
// place of the code. It is a second EditorView on the editor's own state made read-only, so it has every extension of
// the editor and cannot change the song. The inline visuals stay with the editor (inlineWidgets.ts).
import { EditorSelection, EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { SampleFile } from '../shared/sampleClip';
import { takeAudioDrop } from '../ui/audioFiles';
import { el } from '../ui/dom';
import { withoutInlineWidgets } from './inlineWidgets';
import './clipPopup.css';

export interface ClipPopupOptions {
	/** The editor's state now: its document and extensions. */
	state: EditorState;
	/** The part's code, as offsets of the document. */
	from: number;
	to: number;
	title: string;
	/** A click in the code: the offset clicked. */
	go(offset: number): void;
	/** The piano roll or step sequencer of the clip, in a popup over the viewport. */
	editNotes?(): void;
	/** Audio files dropped on it. */
	samples?(files: SampleFile[]): void;
}

export class ClipPopup {
	private readonly root = el('div', 'clip-popup');
	private view?: EditorView;
	private samples?: ClipPopupOptions['samples'];
	private readonly onKey = (event: KeyboardEvent) => event.key === 'Escape' && this.close();

	constructor(host: HTMLElement, say: (problem: string) => void) {
		this.root.hidden = true;
		host.appendChild(this.root);
		this.root.addEventListener('pointerdown', (event) => event.target === this.root && this.close());
		takeAudioDrop(
			this.root,
			(samples) => {
				if (!this.samples) return say('This part has no clip that can take the sample: drop it on the code');
				this.samples(samples);
				this.close();
			},
			say,
		);
	}

	open(options: ClipPopupOptions): void {
		this.close();
		this.samples = options.samples;
		const box = this.root.appendChild(el('div', 'clip-popup-box'));
		const head = box.appendChild(el('div', 'clip-popup-head'));
		head.appendChild(el('span', 'clip-popup-title', options.title));
		head.appendChild(el('span', 'gap'));
		if (options.editNotes) {
			const notes = head.appendChild(el('button', 'tool', 'Edit notes'));
			notes.title = 'Open the piano roll or step sequencer of this part';
			notes.addEventListener('click', () => {
				this.close();
				options.editNotes!();
			});
		}
		const close = head.appendChild(el('button', 'tool', 'Close'));
		close.addEventListener('click', () => this.close());
		const body = box.appendChild(el('div', 'clip-popup-code'));
		body.title = 'Click to go to this place of the code';
		const state = withoutInlineWidgets(options.state).update({
			effects: StateEffect.appendConfig.of([EditorView.editable.of(false), EditorState.readOnly.of(true)]),
			selection: EditorSelection.range(options.from, options.to),
		}).state;
		this.view = new EditorView({ state, parent: body });
		this.view.dispatch({ effects: EditorView.scrollIntoView(options.from, { y: 'start', yMargin: 24 }) });
		body.addEventListener('click', (event) => {
			const offset = this.view?.posAtCoords({ x: event.clientX, y: event.clientY });
			this.close();
			options.go(offset ?? options.from);
		});
		this.root.hidden = false;
		document.addEventListener('keydown', this.onKey);
	}

	close(): void {
		this.view?.destroy();
		this.view = undefined;
		this.root.replaceChildren();
		this.root.hidden = true;
		document.removeEventListener('keydown', this.onKey);
	}

	get isOpen(): boolean {
		return !this.root.hidden;
	}
}
