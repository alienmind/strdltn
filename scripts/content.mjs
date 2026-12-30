// The songs and snippets every user has (content/), as one list beside the bundles: content.json, for the Browser.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const paths = (folder) =>
	readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').slice(folder.length + 1))
		.sort();

/** The song a first visit opens, and the Welcome Screen plays. */
export const DEMO = 'content/demos/on-my-way-to-hell.strudel';

export function writeContent(out) {
	mkdirSync(out, { recursive: true });
	const list = (folder, group) => paths(folder).map((path) => ({ name: path.replace(/\.strudel$/, ''), ...(group ? { group } : {}), text: read(`${folder}/${path}`) }));
	const songs = [...list('content/demos', 'Demos'), ...list('content/examples', 'Examples')];
	writeFileSync(`${out}/content.json`, JSON.stringify({ songs, snippets: list('content/snippets') }));
}
