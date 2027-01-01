// The songs that come with strdltn, for a unit test that wants a whole song: content/songs.json unpacked.
import { readFileSync } from 'node:fs';
import { type BuiltIn, unpackContent } from '../shared/builtIn.ts';

const { songs } = JSON.parse(readFileSync(new URL('../../content/songs.json', import.meta.url), 'utf8'));

export const shippedSongs: BuiltIn['songs'] = unpackContent({ songs, snippets: [] }, (name, error) => {
	throw new Error(`${name}: ${error.message}`);
}).songs;

export function shippedSong(name: string): string {
	const song = shippedSongs.find((one) => one.name === name);
	if (!song) throw new Error(`content/songs.json has no song ${name}`);
	return song.text;
}
