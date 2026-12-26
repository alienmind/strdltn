// Writes the functions video's song and script from video/functions/script.mjs, and fails when a function of upstream's
// reference that the Rack shows (src/shared/rack/coverage.ts) is in no part of it.
//
//   node scripts/functions-build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reference } from '../../node_modules/@strudel/reference/dist/index.mjs';
import { standingOf } from '../../src/shared/rack/coverage.ts';
import { CHAPTERS, HELPERS, SAY } from '../functions/script.mjs';

const video = resolve(import.meta.dirname, '..');
const standings = new Map();
for (const { name, synonyms, kind, meta } of reference.docs) if (name && !name.startsWith('_') && kind !== 'package' && !standings.has(name)) standings.set(name, standingOf({ name, synonyms, file: meta?.filename }));

/** The functions a part stands for: `@Amp_Envelope` is all of that device. */
const expand = (names) => names.flatMap((name) => {
	if (!name.startsWith('@')) return [name];
	const device = name.slice(1).replaceAll('_', ' ');
	const found = [...standings].filter(([, s]) => s?.as === 'device' && s.device === device).map(([n]) => n);
	if (!found.length) throw new Error(`no device ${device}`);
	return found;
});

const seen = new Set();
const scenes = CHAPTERS.map(({ id, title, parts }) => ({
	id,
	title,
	voice: parts.map((part) => part.voice).join(' (pause) '),
	steps: parts.map((part) => {
		// Each function once, in the part that speaks of it first.
		const functions = expand(part.functions).filter((name) => !seen.has(name) && seen.add(name));
		return { part: part.name, cue: part.voice, cards: part.cards, functions, ...(part.with ? { with: part.with } : {}), ...(part.turn ? { turn: part.turn } : {}) };
	}),
}));

const shown = [...standings].filter(([, s]) => s && s.as !== 'none' && s.as !== 'source').map(([name]) => name);
const missing = shown.filter((name) => !seen.has(name));
const unknown = [...seen].filter((name) => !standings.has(name));
if (missing.length || unknown.length) throw new Error(`not in the script: ${missing.join(' ') || '-'}\nnot in the reference: ${unknown.join(' ') || '-'}`);

const camel = scenes.flatMap((s) => s.voice.match(/\b[A-Za-z]+[a-z][A-Z][a-z]+\b/g) ?? []);
const say = { ...Object.fromEntries(camel.map((word) => [word, word.replace(/([a-z])([A-Z])/g, (_, a, b) => `${a}-${b.toLowerCase()}`)])), ...SAY };

const names = CHAPTERS.flatMap((c) => c.parts.map((part) => part.name));
const twice = names.filter((name, i) => names.indexOf(name) !== i || HELPERS[name]);
if (twice.length) throw new Error(`parts with one name: ${twice.join(' ')}`);
const song = [
	'// Every transformation function of Strudel, a line each. S on a line plays it alone.',
	'setcpm(120/4)',
	...CHAPTERS.flatMap((c) => ['', `// ${c.title}`, ...c.parts.map((part) => `${part === CHAPTERS[0].parts[0] ? 'S' : ''}$${part.name}: ${part.code}`)]),
	'',
	'// Along with others',
	...Object.entries(HELPERS).map(([name, code]) => `$${name}: ${code}`),
	'',
].join('\n');
mkdirSync(join(video, 'songs'), { recursive: true });
writeFileSync(join(video, 'songs', 'functions.strudel'), song);
writeFileSync(
	join(video, 'strudel-functions.json'),
	`${JSON.stringify({ title: 'Strudel functions, seen', language: 'en', recording: 'functions', song: 'functions.strudel', subtitle: 'Every Strudel function, seen and heard', endSeconds: 6, layout: { w: 2560, h: 1600, zoomLevel: 3.47 }, sound: { open: 0.9, underVoice: 0.3 }, say, scenes }, null, '\t')}\n`,
);
const characters = scenes.reduce((n, s) => n + s.voice.length, 0);
console.log(`${names.length} parts, ${seen.size} functions (${shown.length} to show), ${characters} characters of voice, about ${Math.round(characters / 15 / 60 + (names.length * 2.5) / 60)} minutes`);
