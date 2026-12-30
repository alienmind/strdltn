// The Share dialog: the song as a link to this page and to strudel.cc, and a field that opens a link of either.
import { songFromLink, songLink, STRUDEL_CC } from '../../shared/shareLink';
import { byId } from './elements';

export class LinkDialog {
	private readonly dialog = byId('links', HTMLDialogElement);
	private readonly ours = byId('link-ours', HTMLInputElement);
	private readonly strudel = byId('link-strudel', HTMLInputElement);
	private readonly paste = byId('link-open', HTMLInputElement);
	private readonly note = byId('link-note', HTMLElement);

	constructor(private readonly opened: (link: string) => void) {
		for (const field of [this.ours, this.strudel]) byId(`${field.id}-copy`, HTMLButtonElement).addEventListener('click', () => void this.copy(field));
		byId('link-close', HTMLButtonElement).addEventListener('click', () => this.dialog.close());
		byId('link-form', HTMLFormElement).addEventListener('submit', (event) => {
			event.preventDefault();
			this.openPasted();
		});
	}

	show(text: string): void {
		this.ours.value = songLink(text, `${location.origin}/`);
		this.strudel.value = songLink(text, STRUDEL_CC);
		this.paste.value = '';
		this.note.textContent = `The link holds the whole song: ${this.ours.value.length} characters.`;
		this.dialog.showModal();
	}

	private async copy(field: HTMLInputElement): Promise<void> {
		field.select();
		try {
			await navigator.clipboard.writeText(field.value);
			this.note.textContent = 'Copied.';
		} catch {
			// The browser keeps the clipboard from this page: the link is selected for the user's own copy.
			this.note.textContent = 'Press Ctrl+C to copy the selected link.';
		}
	}

	private openPasted(): void {
		try {
			const text = songFromLink(this.paste.value);
			if (text === undefined) {
				this.note.textContent = 'This link holds no song. A short strudel.cc link (with a ?) points to its own server and cannot be read here.';
				return;
			}
			this.dialog.close();
			this.opened(this.paste.value.trim());
		} catch (error) {
			this.note.textContent = `Not opened: ${(error as Error).message}.`;
		}
	}
}
