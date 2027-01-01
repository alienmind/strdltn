// Share: the song in front as a link to the page that plays it and to strudel.cc, what the link leaves out and what plays
// there instead, and a field that opens a link of either.
import { type Instead, type MissingSound, shareCheck, withInstead } from '../shared/shareCheck';
import { songFromLink, songLink, STRUDEL_CC } from '../shared/shareLink';
import { el } from '../ui/dom';
import { openDialog } from './dialog';

/** Songs of other people play on an address of their own, away from the songs somebody keeps here. */
const PLAYER: Readonly<Record<string, string>> = { 'livecode.strdltn.com': 'https://play.strdltn.com/' };
const SYNTHS = ['sawtooth', 'supersaw', 'square', 'triangle', 'sine', 'piano'];

export interface SharedSong {
	text: string;
	/** The sounds of the song that are files of this user, which no link carries. */
	own: readonly string[];
	/** Shows a place of the song in the code. */
	goTo(offset: number): void;
}

/** A field with a link, its Copy, and `say` for how that went. */
function linkRow(name: string, say: (text: string) => void): { row: HTMLElement; field: HTMLInputElement } {
	const row = el('label', 'link-row');
	const field = Object.assign(el('input', 'field'), { readOnly: true });
	const copy = el('button', 'plain first', 'Copy');
	copy.addEventListener('click', async () => {
		field.select();
		// The browser can keep the clipboard from a page: then the link is selected for the user's own copy.
		say(await navigator.clipboard.writeText(field.value).then(() => 'Copied.', () => 'Press Ctrl+C to copy the selected link.'));
	});
	row.append(el('span', undefined, name), field, copy);
	return { row, field };
}

/** The choice of what plays in place of one sound. */
function insteadChoice(sound: MissingSound, chosen: (instead: Instead) => void): HTMLElement {
	const cell = el('td');
	const select = cell.appendChild(el('select', 'field'));
	select.setAttribute('aria-label', `Instead of ${sound.name}`);
	const first = typeof sound.instead === 'object' ? sound.instead.sound : undefined;
	const add = (value: string, text = value) => select.append(new Option(text, value));
	if (sound.written) [...new Set([...(first ? [first] : []), ...SYNTHS])].forEach((name) => add(`sound:${name}`, name));
	if (sound.uses.some((use) => use.parts.length)) add('mute', 'Mute the part');
	add('keep', 'Keep it (silent there)');
	if (sound.written) add('other', 'Another sound...');
	select.value = first ? `sound:${first}` : String(sound.instead);
	const other = cell.appendChild(Object.assign(el('input', 'field'), { type: 'text', placeholder: 'Name of a sound', hidden: true }));
	const read = () => {
		other.hidden = select.value !== 'other';
		if (select.value === 'mute' || select.value === 'keep') return chosen(select.value);
		const name = select.value === 'other' ? other.value.trim() : select.value.slice('sound:'.length);
		chosen(name ? { sound: name } : 'keep');
	};
	select.addEventListener('change', () => {
		read();
		if (!other.hidden) other.focus();
	});
	other.addEventListener('input', read);
	return cell;
}

/** The list of what the link leaves out. `changed` after every choice. */
function missingList(missing: readonly MissingSound[], choices: Map<MissingSound, Instead>, goTo: (offset: number) => void, changed: () => void): HTMLElement {
	const box = el('div', 'missing');
	box.append(el('p', 'detail', 'These sounds are not in the link. Choose what plays there instead: only the copy in the link changes, not your song.'));
	const table = box.appendChild(el('table'));
	const head = table.appendChild(el('tr'));
	for (const title of ['Name', 'Used in', 'Instead']) head.append(el('th', undefined, title));
	for (const sound of missing) {
		const row = table.appendChild(el('tr'));
		const name = row.appendChild(el('td'));
		name.append(el('strong', undefined, sound.name), el('span', 'detail', ` ${sound.kind}`));
		const uses = row.appendChild(el('td'));
		for (const { parts, line, from } of sound.uses) {
			const place = uses.appendChild(el('button', 'link', `${parts.join(', ') || 'song'}, line ${line}`));
			place.addEventListener('click', () => goTo(from));
		}
		row.append(insteadChoice(sound, (instead) => {
			choices.set(sound, instead);
			changed();
		}));
	}
	return box;
}

function openLinkForm(note: HTMLElement, opened: (song: string) => void): HTMLElement {
	const form = el('form', 'link-row');
	const paste = Object.assign(el('input', 'field'), { type: 'text', placeholder: 'Paste a link to a song' });
	form.append(el('span', undefined, 'Open a link'), paste, el('button', 'plain', 'Open'));
	form.addEventListener('submit', (event) => {
		event.preventDefault();
		try {
			const song = songFromLink(paste.value);
			if (song === undefined) note.textContent = 'This link holds no song. A short strudel.cc link (with a ?) points to its own server and cannot be read here.';
			else opened(song);
		} catch (error) {
			note.textContent = `Not opened: ${(error as Error).message}.`;
		}
	});
	return form;
}

export function openShare(shared: SharedSong | undefined, opened: (song: string) => void): void {
	const dialog = openDialog('Share', 'share', undefined, true);
	const note = el('p', 'detail');
	if (!shared) dialog.body.append(el('p', 'detail', 'Open a song to get its link.'));
	else {
		const { text, own, goTo } = shared;
		const say = (words: string) => (note.textContent = words);
		const ours = linkRow('Player', say);
		const theirs = linkRow('strudel.cc', say);
		const go = Object.assign(el('a', 'plain first link-go', 'Open in strudel.cc'), { target: '_blank', rel: 'noopener noreferrer' });
		const missing = shareCheck(text, own);
		const choices = new Map(missing.map((sound) => [sound, sound.instead]));
		const write = () => {
			const copy = withInstead(text, missing, (sound) => choices.get(sound) ?? 'keep');
			ours.field.value = songLink(copy, PLAYER[location.hostname] ?? `${location.origin}/`);
			theirs.field.value = go.href = songLink(copy, STRUDEL_CC);
			say(`The link holds the whole song: ${ours.field.value.length} characters.`);
		};
		write();
		if (missing.length) dialog.body.append(missingList(missing, choices, (offset) => {
			dialog.close();
			goTo(offset);
		}, write));
		dialog.body.append(ours.row, theirs.row, go);
	}
	dialog.body.append(openLinkForm(note, (song) => {
		dialog.close();
		opened(song);
	}), note);
}
