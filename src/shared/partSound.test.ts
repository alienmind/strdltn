import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CatalogItem } from './catalog.ts';
import { readClipSource } from './clip.ts';
import { isPlainSound, melodySounds, partSoundEdits, readPartSound } from './partSound.ts';

const read = (code: string) => readPartSound(code, readClipSource(code, 0)!);
function swapped(code: string, name: string): string {
	const result = partSoundEdits(read(code), name);
	if ('refused' in result) return `refused: ${result.refused}`;
	return result.edits.reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);
}

test('the sound of a melody is read and another one written in its place', () => {
	const code = '$lead: note("c3 e3").s("sawtooth").lpf(800)';
	assert.equal(read(code).name, 'sawtooth');
	assert.equal(swapped(code, 'square'), '$lead: note("c3 e3").s("square").lpf(800)');
	assert.equal(swapped('$lead: note("c3")\n  .sound("<sine square>")\n  .gain(.5)', 'piano'), '$lead: note("c3")\n  .sound("piano")\n  .gain(.5)');
});

test('a part with no sound gets one after its notes', () => {
	assert.equal(read('$lead: note("c3").lpf(800)').name, undefined);
	assert.equal(swapped('$lead: note("c3").lpf(800)', 'sine'), '$lead: note("c3").s("sine").lpf(800)');
});

test('a part in clip form has one sound for all its clips', () => {
	const code = '$lead: note("<A@4 B@4>".pickRestart({ A: "c3 e3", B: "g3" })).s("sawtooth")';
	assert.equal(swapped(code, 'sine'), code.replace('sawtooth', 'sine'));
});

test('a sound that code makes is left alone', () => {
	assert.match(swapped('const SOUND = pick()\n$lead: note("c3").s(SOUND)', 'sine'), /^refused/);
});

test('a name is one sound, a pattern is not', () => {
	assert.ok(isPlainSound('gm_piano') && isPlainSound('jazz:3'));
	assert.ok(!isPlainSound('<sine square>') && !isPlainSound('') && !isPlainSound(undefined));
});

test('the synths come first and the drums not at all', () => {
	const item = (sound: string, group: string, category: string, bank?: string) => ({ id: sound, kind: 'sound', label: sound, sound, group, category, ...(bank ? { bank } : {}) }) as CatalogItem;
	const items = [item('gm_flute', 'Soundfonts', 'sounds'), item('bd', 'RolandTR909', 'drums', 'RolandTR909'), item('piano', 'Default samples', 'samples'), item('jazz', 'Default samples', 'samples'), item('triangle', 'Synths', 'sounds'), item('sine', 'Synths', 'sounds')];
	assert.deepEqual(melodySounds(items).map(({ sound }) => sound), ['sine', 'triangle', 'piano', 'gm_flute']);
});
