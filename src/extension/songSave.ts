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

/** `place`: a song that is not in front, as from a control surface. */
export async function saveSong(p: Parts, place?: Place): Promise<Place | undefined> {
	const song = place ? songs.find(place) : front();
	if (!song) return undefined;
	if (!song.unsaved) return (await song.save()) ? song.place : undefined;
	try {
		const playing = p.sessions.isPlaying(song);
		const saved = await songs.saveAs(song, song.name);
		if (!saved) return undefined;
		await p.songs.refresh();
		if (playing) await playOn(p, saved);
		return saved;
	} catch (error) {
		void notices.fail(`strdltn: the song is not saved: ${(error as Error).message}`);
		return undefined;
	}
}

/** The second one is a control surface's: VS Code gives the command of a title bar an argument of its own. */
export function registerSaving(p: Parts): Disposable {
	const ends = [actions.register('strdltn.saveSong', () => saveSong(p)), actions.register('strdltn.surface.save', (place?: Place) => saveSong(p, place))];
	return { dispose: () => ends.forEach((end) => end.dispose()) };
}
