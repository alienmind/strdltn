// The clip editor of a part (src/clip/editor.ts: the piano roll or the step sequencer) as a large popup over the
// viewport of the Strudel editor's page, whatever the viewport shows. One at a time; Close, Escape or a click outside
// takes it away and tells the host. The host (src/extension/clipSlot.ts) opens it and feeds it; the page only mounts.
import type { FromClipPopup, ToClipPopup } from '../shared/clipView';
import { type ClipEditor, mountClipEditor } from '../clip/editor';
import { takeAudioDrop } from '../ui/audioFiles';
import { el } from '../ui/dom';
import './clipPopup.css';

export class ClipEditorPopup {
	private readonly root = el('div', 'clip-popup clip-editor-popup');
	private editor?: ClipEditor;
	private readonly onKey = (event: KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		this.close(true);
	};

	constructor(
		host: HTMLElement,
		private readonly post: (message: FromClipPopup) => void,
	) {
		this.root.hidden = true;
		host.appendChild(this.root);
		takeAudioDrop(this.root, (samples) => this.post({ type: 'clipEditor', message: { type: 'samples', samples } }), (reason) => this.editor?.set({ type: 'refused', reason }));
		this.root.addEventListener('pointerdown', (event) => event.target === this.root && this.close(true));
	}

	handle(message: ToClipPopup): void {
		if (message.type === 'clipEditorOpen') this.open(message.title);
		else if (message.type === 'clipEditor') this.editor?.set(message.message);
		else this.close(false);
	}

	/** Mounts a new editor; it asks the host for its model at once. */
	private open(title: string): void {
		this.drop();
		const box = this.root.appendChild(el('div', 'clip-popup-box clip-editor-box'));
		// The editor's own bar names the part; the close button floats at its right end, so no row is spent on it.
		const close = box.appendChild(el('button', 'tool clip-editor-close', 'Close'));
		close.title = `Close the editor of ${title} (Escape)`;
		close.addEventListener('click', () => this.close(true));
		this.editor = mountClipEditor(box.appendChild(el('div', 'clip-editor-body')), (message) => this.post({ type: 'clipEditor', message }));
		this.root.hidden = false;
		// Capture: Escape closes the popup before the Arrangement or the code under it sees the key.
		document.addEventListener('keydown', this.onKey, true);
		this.post({ type: 'clipEditor', message: { type: 'ready' } });
	}

	/** `byHand`: the user closed it, so the host is told. */
	private close(byHand: boolean): void {
		if (!this.editor) return;
		this.drop();
		if (byHand) this.post({ type: 'clipEditorClosed' });
	}

	private drop(): void {
		this.editor?.dispose();
		this.editor = undefined;
		this.root.replaceChildren();
		this.root.hidden = true;
		document.removeEventListener('keydown', this.onKey, true);
	}

	get isOpen(): boolean {
		return !!this.editor;
	}
}
