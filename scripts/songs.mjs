// The demos and examples live in a repository of their own, with their samples. content/songs.json is our copy of its list:
// each song packed as in a shared link, so that strdltn opens it without the network, and the address of its file.
// `pnpm songs` takes the list as it is there now; `pnpm songs <folder>` takes it from a checkout.
import { readFileSync, writeFileSync } from 'node:fs';
import { songFromLink } from '../src/shared/shareLink.ts';
import { songTitle } from '../src/shared/songTitle.ts';

const LIST = 'https://raw.githubusercontent.com/alienmind/strdltn-demos/main/songs.json';

async function download() {
	const answer = await fetch(LIST);
	if (!answer.ok) throw new Error(`${LIST}: ${answer.status}`);
	return answer.text();
}

const folder = process.argv[2];
const text = (folder ? readFileSync(`${folder}/songs.json`, 'utf8') : await download()).replaceAll('\r\n', '\n');
const { songs } = JSON.parse(text);
for (const { name, link } of songs) if (!songTitle(songFromLink(link) ?? '')) throw new Error(`${name} has no song in its link`);
writeFileSync('content/songs.json', text);
console.log(`content/songs.json: ${songs.length} songs`);
