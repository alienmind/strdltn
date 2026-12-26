// Writes the functions video's song and script from video/functions/script.mjs, and fails when a function of upstream's
// reference that the Rack shows (src/shared/rack/coverage.ts) is in no part of it.
//
//   node scripts/functions-build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reference } from '../../node_modules/@strudel/reference/dist/index.mjs';
import { standingOf } from '../../src/shared/rack/coverage.ts';
import { BAND, CHAPTERS, HELPERS, SAY } from '../functions/script.mjs';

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

/** Seconds of music alone after a part that does not say. */
const LISTEN = 2;
/** Packs of sounds the parts play that the engine does not load by itself: a name that is not loaded is silent. */
const PACKS = ['github:tidalcycles/dirt-samples', 'github:tidalcycles/uzu-wavetables'];
/** Each change of a part finds its text in the line as the changes before it left it. */
for (const { name, code, change = [], voice, turn, editor = [] } of CHAPTERS.flatMap((c) => c.parts)) {
	let line = code;
	for (const [words, ...pairs] of change) {
		if (!voice.includes(words)) throw new Error(`${name}: the voice does not say "${words}"`);
		for (const [from, to] of pairs) {
			if (line.split(from).length !== 2) throw new Error(`${name}: ${from} is not once in ${line}`);
			line = line.replace(from, to);
		}
	}
	for (const words of editor) if (!voice.includes(words)) throw new Error(`${name}: the voice does not say "${words}"`);
	if (turn && !voice.includes(turn[2])) throw new Error(`${name}: the voice does not say "${turn[2]}"`);
}

/** The parts that play along with one: its own `with`, or its band. */
const alongWith = ({ name, with: own }) => {
	if (own) return own.split(' ');
	return Object.entries(BAND).find(([, parts]) => parts.split(' ').includes(name))?.[0].split(' ');
};
const known = CHAPTERS.flatMap((c) => c.parts.map((part) => part.name));
const strangers = [...Object.values(BAND).join(' ').split(' ').filter((name) => !known.includes(name)), ...Object.keys(BAND).join(' ').split(' ').filter((name) => !HELPERS[name])];
if (strangers.length) throw new Error(`the band names no such part: ${strangers.join(' ')}`);

const seen = new Set();
const scenes = CHAPTERS.map(({ id, title, parts }) => ({
	id,
	title,
	voice: parts.map((part) => `${part.voice} (pause ${part.listen ?? LISTEN})`).join(' '),
	steps: parts.map((part) => {
		// Each function once, in the part that speaks of it first.
		const functions = expand(part.functions).filter((name) => !seen.has(name) && seen.add(name));
		return { part: part.name, cue: part.voice.replace(/\(pause[^)]*\) */g, ''), cards: part.cards, functions, ...(alongWith(part) ? { with: alongWith(part) } : {}), ...(part.turn ? { turn: part.turn } : {}), ...(part.editor ? { editor: part.editor } : {}), ...(part.change ? { change: part.change } : {}) };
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
	...PACKS.map((pack) => `samples('${pack}')`),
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
	`${JSON.stringify({ title: 'Strudel functions, explained', language: 'en', recording: 'functions', song: 'functions.strudel', heading: 'Strudel, function by function', subtitle: 'What each one does, what its numbers mean, and why it sounds that way', endSeconds: 6, layout: { w: 2560, h: 1600, zoomLevel: 3.47 }, sound: { open: 0.9, underVoice: 0.3 }, say, scenes }, null, '\t')}\n`,
);
const characters = scenes.reduce((n, s) => n + s.voice.replace(/\(pause[^)]*\) */g, '').length, 0);
const music = scenes.flatMap((s) => [...s.voice.matchAll(/\(pause ([\d.]+)\)/g)]).reduce((n, m) => n + Number(m[1]), 0);
console.log(`${names.length} parts, ${seen.size} functions (${shown.length} to show), ${characters} characters of voice, ${Math.round(music)} s of music alone, about ${Math.round(characters / 775 + music / 60)} minutes`);
