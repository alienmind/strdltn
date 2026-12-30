import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOld, keptAs, songSoundUrls, soundFiles, stamped } from './offlineSounds.ts';

const at = (file: string) => `https://sounds.test/${file}`;
const sounds = [
	{ name: 'RolandTR909_bd', type: 'sample', count: 2, urls: [at('909/bd1.wav'), at('909/bd2.wav')] },
	{ name: 'RolandTR909_hh', type: 'sample', count: 1, urls: [at('909/hh.wav')] },
	{ name: 'RolandTR808_bd', type: 'sample', count: 1, urls: [at('808/bd.wav')] },
	{ name: 'bd', type: 'sample', count: 1, urls: [at('bd.wav')] },
	{ name: 'breaks165', type: 'sample', count: 1, urls: [at('breaks165.wav')] },
	{ name: 'sawtooth', type: 'synth', count: 1 },
	{ name: 'vox', type: 'sample', count: 1, urls: ['blob:https://sounds.test/1'] },
];

test('a sound file and a list of a pack are kept, a page and an address with a question are not', () => {
	assert.equal(keptAs(at('a/B.WAV')), 'sound');
	assert.equal(keptAs('https://x.test/webaudiofontdata/sound/0000_file.js'), 'sound');
	assert.equal(keptAs(at('strudel.json')), 'list');
	assert.equal(keptAs(at('index.html')), undefined);
	assert.equal(keptAs(at('a.wav?key=1')), undefined);
});

test('a kept sound is old after a day', async () => {
	const kept = stamped(new Response('bd', { headers: { 'content-type': 'audio/wav' } }), 1000);
	assert.equal(await kept.clone().text(), 'bd');
	assert.equal(kept.headers.get('content-type'), 'audio/wav');
	assert.equal(isOld(kept, 5000), false);
	assert.equal(isOld(kept, 2 * 24 * 60 * 60 * 1000), true);
});

test('a song needs the sounds its strings name, with their bank', () => {
	assert.deepEqual(songSoundUrls('$: s("bd*4").bank("RolandTR909")', sounds), [at('909/bd1.wav'), at('909/bd2.wav'), at('bd.wav')]);
	assert.deepEqual(songSoundUrls('$: s("<breaks165 ~>")\n// "RolandTR808_bd"', sounds), [at('808/bd.wav'), at('breaks165.wav')]);
	assert.deepEqual(songSoundUrls('$: note("c3").s("sawtooth")', sounds), []);
});

test('own files and files of the page are there already', () => {
	assert.deepEqual(soundFiles(sounds.slice(5)), []);
});
