// Songs that come from outside: from a link, and from the small editor that was here before. Each becomes a file of its
// own and never replaces one. It opens as text and does not play by itself: a song is a program.
import { songFileName } from '../../shared/songTitle';
import { files, ROOT } from './files';
import { disk, here } from './project';
import { window } from './window';

export async function openSong(song: string, folder = ''): Promise<void> {
	const name = songFileName(song).replace(/\.strudel$/, '');
	for (let i = 1; ; i++) {
		const place = here(ROOT).at(folder, `${name}${i > 1 ? ` ${i}` : ''}.strudel`);
		// The same link again: the song is there already.
		if (!files.facts(place.path)) await disk.write(place, song);
		else if ((await disk.text(place)) !== song) continue;
		return window.open(place);
	}
}
