// The clip editor of a part, drawn over the whole Devices view: the piano roll or the step sequencer with its toolbar.
// One at a time; the close button or Escape takes it away and the Racks are there again.
import type { ToClip } from '../shared/clipView.ts';
import type { FromDevices } from '../shared/devices.ts';
import { type ClipEditor, mountClipEditor } from '../clip/editor.ts';
import { el } from '../ui/dom.ts';

export class ClipOverlay {
	private open?: { root: HTMLElement; editor: ClipEditor };

	constructor(
		private readonly host: HTMLElement,
		private readonly post: (message: FromDevices) => void,
	) {
		window.addEventListener('keydown', (event) => {
			if (event.key === 'Escape' && this.open) this.close(true);
		});
	}

	get shown(): boolean {
		return !!this.open;
	}

	/** Mounts a new editor; it asks the host for its model at once. */
	show(title: string): void {
		this.drop();
		const root = this.host.appendChild(el('div', 'clip-overlay'));
		// The editor's own bar names the part; the close button floats at its right end, so no row is spent on it.
		const close = root.appendChild(el('button', 'tool clip-overlay-close', 'Close'));
		close.title = `Back to the Racks (Escape). Editing ${title}`;
		close.addEventListener('click', () => this.close(true));
		const editor = mountClipEditor(root.appendChild(el('div', 'clip-overlay-body')), (message) => this.post({ type: 'clip', message }));
		this.open = { root, editor };
		this.post({ type: 'clip', message: { type: 'ready' } });
	}

	set(message: ToClip): void {
		this.open?.editor.set(message);
	}

	/** `byHand`: the user closed it, so the host is told. */
	close(byHand: boolean): void {
		if (!this.open) return;
		this.drop();
		if (byHand) this.post({ type: 'clipClosed' });
	}

	private drop(): void {
		this.open?.editor.dispose();
		this.open?.root.remove();
		this.open = undefined;
	}
}
