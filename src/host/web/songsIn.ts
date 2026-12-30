// Songs that come from outside: from a link, and from the small editor that was here before. Each becomes a file of its
// own and never replaces one. It opens as text and does not play by itself: a song is a program.
import { songFileName } from '../../web/songTitle';
import { files, ROOT } from './files';
import { Uri } from './uri';
import { window } from './window';

const text = async (uri: Uri): Promise<string | undefined> => files.readFile(uri).then((bytes) => new TextDecoder().decode(bytes), () => undefined);

export async function openSong(song: string, folder = ''): Promise<void> {
	const name = songFileName(song).replace(/\.strudel$/, '');
	for (let i = 1; ; i++) {
		const uri = Uri.joinPath(Uri.file(ROOT), folder, `${name}${i > 1 ? ` ${i}` : ''}.strudel`);
		const there = await text(uri);
		// The same link again: the song is there already.
		if (there === undefined) await files.writeFile(uri, new TextEncoder().encode(song));
		else if (there !== song) continue;
		await window.open(uri);
		return;
	}
}
