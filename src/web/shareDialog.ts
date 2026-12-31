// Share: the song in front as a link to this page and to strudel.cc, and a field that opens a link of either.
import { songFromLink, songLink, STRUDEL_CC } from '../shared/shareLink';
import { el } from '../ui/dom';
import { openDialog } from './dialog';

/** `own`: the sounds of the song that are files of this user, which no link carries. */
export function openShare(text: string | undefined, own: readonly string[], opened: (song: string) => void): void {
	const dialog = openDialog('Share', 'share');
	const note = el('p', 'detail');
	const link = (name: string, value: string) => {
		const row = el('label', 'link-row');
		const field = Object.assign(el('input', 'field'), { readOnly: true, value });
		const copy = el('button', 'plain first', 'Copy');
		copy.addEventListener('click', async () => {
			field.select();
			// The browser can keep the clipboard from a page: then the link is selected for the user's own copy.
			note.textContent = await navigator.clipboard.writeText(value).then(() => 'Copied.', () => 'Press Ctrl+C to copy the selected link.');
		});
		row.append(el('span', undefined, name), field, copy);
		return row;
	};
	if (text === undefined) dialog.body.append(el('p', 'detail', 'Open a song to get its link.'));
	else {
		const ours = songLink(text, `${location.origin}/`);
		const theirs = songLink(text, STRUDEL_CC);
		const go = Object.assign(el('a', 'plain first link-go', 'Open in strudel.cc'), { href: theirs, target: '_blank', rel: 'noopener noreferrer' });
		dialog.body.append(link('This page', ours), link('strudel.cc', theirs), go);
		note.textContent = `The link holds the whole song: ${ours.length} characters.`;
		if (own.length) dialog.body.append(el('p', 'detail', `Your own samples are not in the link: ${own.join(', ')}. Others hear them once the samples folder is on GitHub and the song loads it with samples('github:...').`));
	}
	const form = el('form', 'link-row');
	const paste = Object.assign(el('input', 'field'), { type: 'text', placeholder: 'Paste a link to a song' });
	form.append(el('span', undefined, 'Open a link'), paste, el('button', 'plain', 'Open'));
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		try {
			const song = songFromLink(paste.value);
			if (song === undefined) {
				note.textContent = 'This link holds no song. A short strudel.cc link (with a ?) points to its own server and cannot be read here.';
				return;
			}
			dialog.close();
			opened(song);
		} catch (error) {
			note.textContent = `Not opened: ${(error as Error).message}.`;
		}
	});
	dialog.body.append(form, note);
}
