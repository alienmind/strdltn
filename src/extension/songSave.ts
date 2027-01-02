// Saving a song that has no file yet: a demo, a new track without a folder.
import { actions, type Disposable, notices, type Place, type Song, songs, tabs } from '#host';
import type { Parts } from './parts';

/** The song in front, in either editor. */
const front = (): Song | undefined => {
	const place = tabs.front?.place;
	return place && songs.find(place);
};

/** In VS Code the file opens in a new editor with an engine of its own: a song that played goes on there from its start. */
async function playOn(p: Parts, place: Place): Promise<void> {
	const saved = await songs.read(place);
	const session = await p.transport.engineFor(saved);
	if (session && !session.started) session.play();
}

export async function saveSong(p: Parts): Promise<Place | undefined> {
	const song = front();
	if (!song) return undefined;
	if (!song.unsaved) return (await song.save()) ? song.place : undefined;
	try {
		const playing = p.sessions.isPlaying(song);
		const place = await songs.saveAs(song, song.name);
		if (!place) return undefined;
		await p.songs.refresh();
		if (playing) await playOn(p, place);
		return place;
	} catch (error) {
		void notices.fail(`strdltn: the song is not saved: ${(error as Error).message}`);
		return undefined;
	}
}

export const registerSaving = (p: Parts): Disposable => actions.register('strdltn.saveSong', () => saveSong(p));
