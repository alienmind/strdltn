import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, PACK_CATEGORIES, PACK_RULES } from './packRules.ts';

const is = (path: string) => classify(path)?.category;

test('the rules are in an order where the special one comes first', () => {
	const order = PACK_RULES.map(({ category }) => category);
	assert.equal(new Set(order).size, order.length, 'a second rule of a category would never be reached by its name');
	assert.equal(order[0], 'loop');
	for (const [first, then] of [['oh', 'hh'], ['cp', 'sd'], ['rim', 'sd'], ['bd', 'bass'], ['lt', 'mt'], ['ht', 'mt'], ['cb', 'perc']] as const) assert.ok(order.indexOf(first) < order.indexOf(then), `${first} before ${then}`);
	const known = new Set<string>(PACK_CATEGORIES.map(({ id }) => id));
	assert.ok(order.every((category) => known.has(category)));
});

test('a name says what the sound is', () => {
	const cases: Record<string, string> = {
		'kick_loop_120bpm.wav': 'loop',
		'Amen Break.wav': 'loop',
		'Kit 01 Full Mix 126 G#.wav': 'loop',
		'EBM_SEQUENCE_126_Am_6.wav': 'loop',
		'loopy_kick.wav': 'bd',
		'Open Hat 3.wav': 'oh',
		'closed-hat-1.wav': 'hh',
		'HH_09.wav': 'hh',
		'024 SETECHNO - Hihat.wav': 'hh',
		'snare_clap.wav': 'cp',
		'SD_001.wav': 'sd',
		'TR808-Kick_01.wav': 'bd',
		'BD 4.wav': 'bd',
		'sidestick.wav': 'rim',
		'conga_hi.wav': 'perc',
		'Clave 2.wav': 'perc',
		'Crash 1.wav': 'cr',
		'ride_02.wav': 'rd',
		'001 SETECHNO - Glitch.wav': 'perc',
		'ISR_EBM_57_Perc.wav': 'perc',
		'vox_chop.wav': 'vox',
		'ISR_EBM_01_Atmo.wav': 'fx',
		'EBM_DRONE_126_Abm_11.wav': 'fx',
		'ISR_EBM_Vocal_Oh.wav': 'vox',
		'Low Tom.wav': 'lt',
		'tom_hi_2.wav': 'ht',
		'Tom 1.wav': 'mt',
		'Cowbell.wav': 'cb',
		'Tambourine 2.wav': 'tb',
		'Shaker-3.wav': 'sh',
		'EBM_BASS_126_Gm_7.wav': 'bass',
		'Chord Stab.wav': 'synth',
	};
	for (const [name, category] of Object.entries(cases)) assert.equal(is(name), category, name);
});

test('a hat that does not say open is a closed one', () => {
	for (const name of ['hat_12.wav', 'hihat_3.wav', 'HH_1.wav']) assert.equal(is(name), 'hh', name);
});

test('a name that says nothing is not guessed', () => {
	for (const name of ['abdomen.wav', 'ambient_pad.wav', '001.wav']) assert.equal(classify(name), undefined, name);
});

test('a folder that says loop wins over the name of the file', () => {
	assert.deepEqual(classify('loops/kick/kick_001.wav'), { category: 'loop', by: 'loop folder', from: 'loops' });
});

test('a folder is read when the name says nothing, without its tempo', () => {
	assert.deepEqual(classify('Kit 01 G# 126 BPM/Kick 3.wav'), { category: 'bd', by: 'name', from: 'Kick 3' });
	assert.deepEqual(classify('EBM_SYN/EBM_1.wav'), { category: 'synth', by: 'folder', from: 'EBM_SYN' });
	assert.equal(classify('Kit 01 G# 126 BPM/03.wav'), undefined);
	assert.equal(is('Snares/Kicks/01.wav'), 'bd', 'the nearest folder first');
});
