// One WAV per scene with ElevenLabs, and their durations: the same output as make_voice.py (Piper), so the
// composition does not change. The voice, model and settings are in video.config.json (`elevenlabs`).
//
//   node scripts/make_voice_elevenlabs.mjs                  promo (video/script.json) -> tmp/promo/voice/<voice>/
//   node scripts/make_voice_elevenlabs.mjs walkthrough      walkthrough.json         -> tmp/walkthrough/voice/<voice>/
//   node scripts/make_voice_elevenlabs.mjs fm1              fm1.json                 -> tmp/fm1/voice/<voice>/
//   node scripts/make_voice_elevenlabs.mjs daw              strdltn-v0.8.0.json      -> tmp/daw/voice/<voice>/
//   node scripts/make_voice_elevenlabs.mjs <recording>      any script in video/ with that `recording` (recordings.mjs)
//   node scripts/make_voice_elevenlabs.mjs voices           lists the account's premade voices, makes no speech
//
// The key: ELEVENLABS_API_KEY, from the environment or from the .env at the repository root that
// `npx @elevenlabs/cli onboard init` wrote. It is never printed.
//
// Every scene is one request per stretch of speech between `(pause)` marks, with the text before and after it as
// `previousText` / `nextText` (ElevenLabs' request stitching), so the scenes sound like one read and not like
// clips. A `(pause)` is silence. A request is kept in a cache under the voice folder, keyed by its text, its
// neighbours, the voice, the model and the settings, so changing one line makes only that line again.
//
// It also writes words.json: when each word is said (words.mjs), which paces the capture (cues.cjs) and the captions.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { RECORDINGS } from './recordings.mjs';
import { sentencesOf, wordsOf } from './words.mjs';

const video = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(video, '..');
const envFile = join(root, '.env');
if (!process.env.ELEVENLABS_API_KEY && existsSync(envFile)) process.loadEnvFile(envFile);
if (!process.env.ELEVENLABS_API_KEY) {
	console.error('No ELEVENLABS_API_KEY: run `npx -y @elevenlabs/cli@latest onboard init` at the repository root.');
	process.exit(1);
}

const config = JSON.parse(readFileSync(join(video, 'video.config.json'), 'utf8'));
const settings = config.elevenlabs ?? {};
const client = new ElevenLabsClient();
const what = process.argv[2] ?? 'promo';

if (what === 'voices') {
	const { voices } = await client.voices.getAll();
	for (const voice of voices) console.log(`${voice.voiceId}  ${voice.name}  (${voice.category}) ${Object.values(voice.labels ?? {}).join(', ')}`);
	process.exit(0);
}

if (!settings.voiceId) throw new Error('Set elevenlabs.voiceId in video/video.config.json');
const scriptFile = RECORDINGS[what];
if (!scriptFile) throw new Error(`No recording ${what}: one of ${Object.keys(RECORDINGS).join(', ')}`);
const assets = join(root, 'tmp', what);
const out = join(assets, 'voice', config.voice);
const cache = join(out, 'cache');
mkdirSync(cache, { recursive: true });

/** PCM at 24 kHz, 16 bit, mono: on every plan, and no decoder needed to measure or join it. */
const RATE = 24000;
const FORMAT = 'pcm_24000';
/** A `(pause)` in a line: a beat of music with no voice. `(pause 2.5)` says its seconds. */
const PAUSE_SECONDS = settings.pauseSeconds ?? 0.8;
/** Silence after each stretch of speech inside a scene, so sentences do not run into a pause. */
const GAP_SECONDS = 0.15;

const silence = (seconds) => Buffer.alloc(Math.round(seconds * RATE) * 2);

/**
 * The voice up to a peak of 0.95, at most +14 dB. ElevenLabs' PCM came at about -10 dB peak and -28 dB on average,
 * under a music bed normalised to 0.95, and the maintainer found the voice too low (2026-11-29). Applied when the
 * scene is put together, so the cache keeps the original and no line is asked again.
 */
function loud(pcm) {
	let peak = 1;
	for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
	const gain = Math.min(5, (0.95 * 32767) / peak);
	const out = Buffer.alloc(pcm.length);
	for (let i = 0; i < pcm.length; i += 2) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm.readInt16LE(i) * gain))), i);
	return out;
}

function wav(pcm) {
	const header = Buffer.alloc(44);
	header.write('RIFF', 0);
	header.writeUInt32LE(36 + pcm.length, 4);
	header.write('WAVE', 8);
	header.write('fmt ', 12);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(RATE, 24);
	header.writeUInt32LE(RATE * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write('data', 36);
	header.writeUInt32LE(pcm.length, 40);
	return Buffer.concat([header, pcm]);
}

/**
 * How a line is said, where it differs from how it is written. The captions show the script as written,
 * "[str]dltn Live[code]"; the voice says "Strudelton Livecode" (a voice engine spells the brackets out otherwise).
 * The full name first: "[str]dltn Live" alone is the same product, and a bare "[str]dltn" is the short name.
 */
const SAY = [
	[/\[str\]dltn Live\[code\]/g, 'Strudelton Livecode'],
	[/\[str\]dltn Live\b/g, 'Strudelton Livecode'],
	[/\[str\]dltn/g, 'Strudelton'],
];
/** Words of one script that are said in another way (its `say`): function names, in a video about functions. */
let own = {};
/** Sentences of the script that are asked for with no text around them, and how they are said (its `alone`). */
let alone = {};
/** The script's language when it is not English, the language of the voice: its text alone would be read with a guess. */
let languageCode;
/** In English the voice says "Strudel" the German way at times, with a "sh"; written like this it does not. */
const english = (text) => (languageCode ? text : text.replace(/\bStrudel/g, 'Stroodle'));
const spoken = (text) => english(SAY.reduce((t, [from, to]) => t.replace(from, to), text)).replace(/\p{L}+/gu, (word) => (Object.hasOwn(own, word) ? own[word] : word));

/** The line as stretches of speech (`text` as said, `written` as in the script) and pauses, in order. */
function parts(voice) {
	return voice
		.split(/(\(pause(?: [\d.]+)?\))/)
		.map((part) => part.trim())
		.filter(Boolean)
		.map((part) => {
			const pause = /^\(pause(?: ([\d.]+))?\)$/.exec(part);
			return pause ? { pause: Number(pause[1] ?? PAUSE_SECONDS) } : { written: part };
		})
		.flatMap((part) => (part.pause ? [part] : stretchesOf(part.written)));
}

/** A stretch of speech, cut around the sentences that are read alone. */
function stretchesOf(written) {
	const sentence = Object.keys(alone).find((text) => written.includes(text));
	if (!sentence) return written ? [{ text: spoken(written), written }] : [];
	const from = written.indexOf(sentence);
	const read = { text: spoken(alone[sentence] || sentence), written: sentence, alone: true };
	return [...stretchesOf(written.slice(0, from).trim()), read, ...stretchesOf(written.slice(from + sentence.length).trim())];
}

/** What this run asked ElevenLabs for: characters of speech made, seconds of speech aligned. */
let spent = 0;
let aligned = 0;

async function speak(text, previousText, nextText) {
	const request = {
		text,
		modelId: settings.model ?? 'eleven_v4',
		outputFormat: FORMAT,
		...(languageCode ? { languageCode } : {}),
		voiceSettings: { stability: settings.stability ?? 0.5, similarityBoost: settings.similarityBoost ?? 0.75 },
		...(previousText ? { previousText } : {}),
		...(nextText ? { nextText } : {}),
	};
	const key = createHash('sha256').update(JSON.stringify({ voice: settings.voiceId, ...request })).digest('hex').slice(0, 20);
	const file = join(cache, `${key}.pcm`);
	const timesFile = join(cache, `${key}.times.json`);
	if (!existsSync(file)) {
		const chunks = [];
		for await (const chunk of await client.textToSpeech.convert(settings.voiceId, request)) chunks.push(Buffer.from(chunk));
		spent += text.length;
		writeFileSync(file, Buffer.concat(chunks));
	}
	const pcm = readFileSync(file);
	// Forced alignment of the audio with its text, not the times the speech request can answer: with eleven_v4 those were
	// up to 0.6 s late on a word before a comma or a full stop (measured on four scenes).
	if (!existsSync(timesFile)) writeFileSync(timesFile, JSON.stringify(await align(file, pcm, text)));
	return { pcm, times: JSON.parse(readFileSync(timesFile, 'utf8')) };
}

/** When each character of `text` is said in the speech: `[character, start, end]`, in seconds. */
async function align(file, pcm, text) {
	const wavFile = file.replace(/\.pcm$/, '.wav');
	writeFileSync(wavFile, wav(pcm));
	// The whole file at once and a short limit: a streamed upload can stand still until the SDK's limit of 240 s.
	const upload = new File([readFileSync(wavFile)], 'line.wav', { type: 'audio/wav' });
	const answer = await client.forcedAlignment.create({ file: upload, text }, { timeoutInSeconds: 30, maxRetries: 3 });
	aligned += pcm.length / 2 / RATE;
	return answer.characters.map((c) => [c.text, c.start, c.end]);
}

const script = JSON.parse(readFileSync(join(video, scriptFile), 'utf8'));
own = script.say ?? {};
alone = script.alone ?? {};
if (script.language && script.language !== 'en') languageCode = script.language;
const { scenes } = script;
// The whole read as one list of stretches, so each knows what is said before and after it, across scenes too.
const stretches = scenes.flatMap((scene) => parts(scene.voice).filter((part) => !part.pause).map((part) => part.text));
let index = 0;
const durations = {};
const timed = {};
let total = 0;
for (const scene of scenes) {
	const pieces = [];
	const words = [];
	let at = 0;
	const add = (pcm) => {
		pieces.push(pcm);
		at += pcm.length / 2 / RATE;
	};
	for (const part of parts(scene.voice)) {
		if (part.pause) {
			add(silence(part.pause));
			continue;
		}
		const speech = await (part.alone ? speak(part.text) : speak(part.text, stretches[index - 1], stretches[index + 1]));
		words.push(...wordsOf(part.written, speech.times, speech.pcm, RATE, at, spoken));
		add(speech.pcm);
		add(silence(GAP_SECONDS));
		index++;
	}
	const pcm = loud(Buffer.concat(pieces));
	writeFileSync(join(out, `${scene.id}.wav`), wav(pcm));
	const seconds = pcm.length / 2 / RATE;
	durations[scene.id] = Math.round(seconds * 100) / 100;
	timed[scene.id] = { seconds: durations[scene.id], sentences: sentencesOf(words) };
	total += seconds;
	console.log(`${scene.id.padEnd(16)} ${seconds.toFixed(2).padStart(6)} s`);
}
writeFileSync(join(out, 'durations.json'), JSON.stringify(durations, null, 2));
writeFileSync(join(out, 'words.json'), JSON.stringify(timed, null, 1));
console.log(`asked: ${spent} characters of speech, ${aligned.toFixed(1)} s of speech aligned`);
console.log(`total voice ${total.toFixed(1)} s -> ${out}`);
