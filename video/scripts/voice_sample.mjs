// A short read to judge the voice in another language before a whole script is made (doc/VIDEO.md, "Languages").
//
//   node scripts/voice_sample.mjs <language code> <text file> <out.wav>
//
// Uses the voice, model and settings of video.config.json, as make_voice_elevenlabs.mjs does. Never prints the key.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';

const [language, from, to] = process.argv.slice(2);
const video = resolve(import.meta.dirname, '..');
if (!process.env.ELEVENLABS_API_KEY) process.loadEnvFile(join(video, '..', '.env'));
const { elevenlabs } = JSON.parse(readFileSync(join(video, 'video.config.json'), 'utf8'));
const text = readFileSync(resolve(from), 'utf8').trim();

const RATE = 24000;
const chunks = [];
const speech = await new ElevenLabsClient().textToSpeech.convert(elevenlabs.voiceId, {
	text,
	modelId: elevenlabs.model,
	languageCode: language,
	outputFormat: 'pcm_24000',
	voiceSettings: { stability: elevenlabs.stability, similarityBoost: elevenlabs.similarityBoost },
});
for await (const chunk of speech) chunks.push(Buffer.from(chunk));
const pcm = Buffer.concat(chunks);

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write('WAVEfmt ', 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(RATE, 24);
header.writeUInt32LE(RATE * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(pcm.length, 40);
writeFileSync(resolve(to), Buffer.concat([header, pcm]));
console.log(`${text.length} characters, ${(pcm.length / 2 / RATE).toFixed(1)} s -> ${to}`);
