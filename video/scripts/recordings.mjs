// The recordings: every script in video/*.json that has scenes, by the name in its `recording` field. A new video is a
// new script file and its scenes (scripts/scenes-<recording>.cjs); no list to keep.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const video = resolve(import.meta.dirname, '..');

/** Recording name to script file: `{ promo: 'script.json', daw: 'strdltn-v0.8.0.json', ... }`. */
export const RECORDINGS = Object.fromEntries(
	readdirSync(video)
		.filter((file) => file.endsWith('.json'))
		.map((file) => [JSON.parse(readFileSync(join(video, file), 'utf8')), file])
		.filter(([script]) => script.recording && Array.isArray(script.scenes))
		.map(([script, file]) => [script.recording, file]),
);
