import assert from 'node:assert/strict';
import test from 'node:test';
import type { Lane } from './arrangement.ts';
import { type PartChoice, type PartsMode, playingChains, type PlayingSong, shownParts } from './partChoice.ts';

const lane = (chain: string, ...clips: [start: number, bars: number][]): Lane => ({
	chain,
	clips: clips.map(([start, bars]) => ({ section: 0, start, bars, density: [], notes: [], ticks: [], pitched: false })),
});
const song: PlayingSong = {
	parts: [{ chain: 0 }, { chain: 1 }, { chain: 2 }],
	lanes: [lane('$kick', [4, 8]), lane('$bass', [0, 4]), lane('$pad', [0, 12])],
	sections: [
		{ label: 'intro', start: 0, cycles: 4 },
		{ label: 'drop', start: 4, cycles: 8 },
	],
};

test('what a view shows, in a few words', () => {
	const choice = (mode: PartsMode, ...shown: boolean[]): PartChoice => ({ mode, parts: shown.map((on, i) => ({ name: ['kick', 'bass', 'pad'][i] ?? '', shown: on })) });
	assert.equal(shownParts(choice('chosen', false, true, false)), 'bass');
	assert.equal(shownParts(choice('chosen', true, true, false)), 'kick +1');
	assert.equal(shownParts(choice('chosen', true, true, true)), 'All parts', 'no part was chosen yet');
	assert.equal(shownParts(choice('chosen', true)), 'kick', 'the only part has its name');
	assert.equal(shownParts(choice('chosen', false, false)), 'No part');
	assert.equal(shownParts(choice('all', true, true)), 'All parts');
	assert.equal(shownParts(choice('playing', true, false)), 'Playing now');
	assert.equal(shownParts(choice('all')), '', 'a song with no parts');
	assert.equal(shownParts(choice('shared')), 'Shared', 'the functions need no part');
});

test('the parts of the section where the song is', () => {
	assert.deepEqual(playingChains(song, 1.5, []), [1, 2]);
	assert.deepEqual(playingChains(song, 4, []), [0, 2]);
	assert.deepEqual(playingChains(song, 13, []), [1, 2], 'the song starts over after its last bar');
});

test('a stopped song shows the parts of its first section', () => {
	assert.deepEqual(playingChains(song, undefined, []), [1, 2]);
});

test('a part launched by hand plays its clip, or nothing when it was stopped', () => {
	assert.deepEqual(playingChains(song, 1.5, [{ chain: '$kick', at: 1, section: 1 }, { chain: '$pad', at: 1 }]), [0, 1]);
	assert.deepEqual(playingChains(song, 1.5, [{ chain: '$kick', at: 2, section: 1 }]), [1, 2], 'a launch that still waits changes nothing');
});

test('the members of a stack are one chain', () => {
	assert.deepEqual(playingChains({ ...song, parts: [{ chain: 0 }, { chain: 0 }, { chain: 1 }] }, 4, []), [0, 1]);
});

test('a song that was not sampled says nothing', () => {
	assert.equal(playingChains({ ...song, lanes: [lane('$kick'), lane('$bass'), lane('$pad')] }, 1, []), undefined);
});
