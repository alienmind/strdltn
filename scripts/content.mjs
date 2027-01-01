// The songs and snippets every user has (content/), as one list beside the bundles: content.json, for the Browser.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { songFromLink } from '../src/shared/shareLink.ts';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const paths = (folder) =>
	readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').slice(folder.length + 1))
		.sort();
const packedSongs = () => JSON.parse(read('content/songs.json')).songs;

/** The song a first visit opens, and the Welcome Screen plays. */
export const demoText = () => songFromLink(packedSongs().find(({ name }) => name === 'on-my-way-to-hell').link);

export function writeContent(out) {
	mkdirSync(out, { recursive: true });
	const snippets = paths('content/snippets').map((path) => ({ name: path.replace(/\.strudel$/, ''), text: read(`content/snippets/${path}`) }));
	writeFileSync(`${out}/content.json`, JSON.stringify({ songs: packedSongs(), snippets }));
}
