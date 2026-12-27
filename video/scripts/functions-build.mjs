// Writes the functions video's song and script from video/functions/script.mjs, and fails when a function of upstream's
// reference that the Rack shows (src/shared/rack/coverage.ts) is in no part of it.
//
// The German and the Spanish script have the words of video/functions/de.mjs and es.mjs on the same parts, song and gestures.
//
//   node scripts/functions-build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reference } from '../../node_modules/@strudel/reference/dist/index.mjs';
import { standingOf } from '../../src/shared/rack/coverage.ts';
import * as de from '../functions/de.mjs';
import * as es from '../functions/es.mjs';
import { ALONE, BAND, CHAPTERS, HELPERS, SAY } from '../functions/script.mjs';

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

/** Each change of a part, `[words, [from, to], ..., 'card|card']` (the cards only where they are not the ones the change brings), finds its text in the line as the changes before it left it, and the voice says the words of every gesture. */
function checkPart({ name, code, change = [], voice, turn, editor = [] }) {
	let line = code;
	for (const [from, to] of change.flatMap(([, ...pairs]) => pairs.filter(Array.isArray))) {
		if (line.split(from).length !== 2) throw new Error(`${name}: ${from} is not once in ${line}`);
		line = line.replace(from, to);
	}
	for (const words of [...change.map(([said]) => said), ...editor, ...(turn ? [turn[2]] : [])]) if (!voice.includes(words)) throw new Error(`${name}: the voice does not say "${words}"`);
}

/** The chapters with a translation's words: every part has to be in it, with words for each of its gestures. */
function translated({ TITLES, PARTS }) {
	return CHAPTERS.map((chapter) => ({
		...chapter,
		title: TITLES[chapter.id],
		parts: chapter.parts.map((part) => {
			const own = PARTS[part.name];
			if (!own) throw new Error(`${part.name}: not translated`);
			for (const key of ['change', 'editor']) if ((own[key]?.length ?? 0) !== (part[key]?.length ?? 0)) throw new Error(`${part.name}: ${part[key]?.length ?? 0} words for ${key}, not ${own[key]?.length ?? 0}`);
			if (!!own.turn !== !!part.turn) throw new Error(`${part.name}: words for turn`);
			return {
				...part,
				voice: own.voice,
				...(part.change ? { change: part.change.map(([, ...pairs], i) => [own.change[i], ...pairs]) } : {}),
				...(part.turn ? { turn: [part.turn[0], part.turn[1], own.turn] } : {}),
				...(part.editor ? { editor: own.editor } : {}),
			};
		}),
	}));
}

/** The parts that play along with one: its own `with`, or its band. */
const alongWith = ({ name, with: own }) => {
	if (own) return own.split(' ');
	return Object.entries(BAND).find(([, parts]) => parts.split(' ').includes(name))?.[0].split(' ');
};
const known = CHAPTERS.flatMap((c) => c.parts.map((part) => part.name));
const strangers = [...Object.values(BAND).join(' ').split(' ').filter((name) => !known.includes(name)), ...Object.keys(BAND).join(' ').split(' ').filter((name) => !HELPERS[name])];
if (strangers.length) throw new Error(`the band names no such part: ${strangers.join(' ')}`);

/** The scenes of a script, a chapter each, and the functions they show. */
function scenesOf(chapters) {
	const seen = new Set();
	const scenes = chapters.map(({ id, title, parts }) => ({
		id,
		title,
		voice: parts.map((part) => `${part.voice} (pause ${part.listen ?? LISTEN})`).join(' '),
		steps: parts.map((part) => {
			checkPart(part);
			// Each function once, in the part that speaks of it first.
			const functions = expand(part.functions).filter((name) => !seen.has(name) && seen.add(name));
			return { part: part.name, cue: part.voice.replace(/\(pause[^)]*\) */g, ''), cards: part.cards, functions, ...(alongWith(part) ? { with: alongWith(part) } : {}), ...(part.turn ? { turn: part.turn } : {}), ...(part.editor ? { editor: part.editor } : {}), ...(part.change ? { change: part.change } : {}) };
		}),
	}));
	return { scenes, seen };
}

/** How the voice says each name of two words in the text (`echoWith`: "echo-with"), and the script's own words. */
function sayOf(scenes, own) {
	const camel = scenes.flatMap((s) => s.voice.match(/\b[A-Za-z]+[a-z][A-Z][a-z]+\b/g) ?? []);
	return { ...Object.fromEntries(camel.map((word) => [word, word.replace(/([a-z])([A-Z])/g, (_, a, b) => `${a}-${b.toLowerCase()}`)])), ...own };
}

const { seen } = scenesOf(CHAPTERS);
const shown = [...standings].filter(([, s]) => s && s.as !== 'none' && s.as !== 'source').map(([name]) => name);
const missing = shown.filter((name) => !seen.has(name));
const unknown = [...seen].filter((name) => !standings.has(name));
if (missing.length || unknown.length) throw new Error(`not in the script: ${missing.join(' ') || '-'}\nnot in the reference: ${unknown.join(' ') || '-'}`);

const names = CHAPTERS.flatMap((c) => c.parts.map((part) => part.name));
const twice = names.filter((name, i) => names.indexOf(name) !== i || HELPERS[name]);
if (twice.length) throw new Error(`parts with one name: ${twice.join(' ')}`);
/** Functions of our own that a part calls: the gate of the demo song. */
const OWN_FUNCTIONS = [
	'// @credits Switch Angel',
	"register('trancegate', (density, seed, length, x) => x.struct(rand.mul(reify(density).add(.5)).round().seg(16).rib(seed, length)).clip(.7))",
];
const song = [
	'// Every transformation function of Strudel, a line each. S on a line plays it alone.',
	'setcpm(120/4)',
	...PACKS.map((pack) => `samples('${pack}')`),
	...OWN_FUNCTIONS,
	...CHAPTERS.flatMap((c) => ['', `// ${c.title}`, ...c.parts.map((part) => `${part === CHAPTERS[0].parts[0] ? 'S' : ''}$${part.name}: ${part.code}`)]),
	'',
	'// Along with others',
	...Object.entries(HELPERS).map(([name, code]) => `$${name}: ${code}`),
	'',
].join('\n');
mkdirSync(join(video, 'songs'), { recursive: true });
writeFileSync(join(video, 'songs', 'functions.strudel'), song);

/** Writes one language's script and says how long it will be. */
function write(file, { chapters, own, alone, ...head }) {
	const { scenes } = scenesOf(chapters);
	for (const sentence of Object.keys(alone ?? {})) if (!scenes.some((s) => s.voice.includes(sentence))) throw new Error(`read alone, but not in the script: ${sentence}`);
	const script = { title: head.heading, ...head, song: 'functions.strudel', endSeconds: 6, layout: { w: 2560, h: 1600, zoomLevel: 3.47 }, sound: { open: 0.9, underVoice: 0.3 }, say: sayOf(scenes, own), ...(alone ? { alone } : {}), scenes };
	writeFileSync(join(video, file), `${JSON.stringify(script, null, '\t')}\n`);
	const characters = scenes.reduce((n, s) => n + s.voice.replace(/\(pause[^)]*\) */g, '').length, 0);
	const music = scenes.flatMap((s) => [...s.voice.matchAll(/\(pause ([\d.]+)\)/g)]).reduce((n, m) => n + Number(m[1]), 0);
	console.log(`${file}: ${names.length} parts, ${seen.size} functions (${shown.length} to show), ${characters} characters of voice, ${Math.round(music)} s of music alone, about ${Math.round(characters / 775 + music / 60)} minutes`);
}
write('strudel-functions.json', { chapters: CHAPTERS, own: SAY, alone: ALONE, language: 'en', recording: 'functions', heading: 'Learn with [str]dltn Live[code]', subtitle: 'A visual introduction to the Strudel language' });
write('strudel-functions-de.json', { chapters: translated(de), own: de.SAY, language: 'de', recording: 'functions-de', gestures: 'functions', heading: de.TITLE, subtitle: de.SUBTITLE });
write('strudel-functions-es.json', { chapters: translated(es), own: es.SAY, language: 'es', recording: 'functions-es', gestures: 'functions', heading: es.TITLE, subtitle: es.SUBTITLE });
