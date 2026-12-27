import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rivalsOf, stagesWithoutTab, stopTargets } from './oneEngine.ts';

const seat = (id: string, song: string, started: boolean, lastActiveAt = 0) => ({ id, song, started, lastActiveAt });

test('an engine that starts a song stops the other engines that play it, and no other song', () => {
	const engines = [seat('stage', 'a', true), seat('editor', 'a', true), seat('other', 'b', true), seat('idle', 'a', false)];
	assert.deepEqual(rivalsOf(engines, 'editor'), ['stage']);
	assert.deepEqual(rivalsOf(engines, 'other'), []);
	assert.deepEqual(rivalsOf(engines, 'unknown'), []);
});

test('Stop reaches every engine that plays the song in front', () => {
	const engines = [seat('stage', 'a', true), seat('editor', 'a', true), seat('other', 'b', true)];
	assert.deepEqual(stopTargets(engines, 'a'), ['stage', 'editor']);
});

test('with the song in front silent, Stop reaches the song that plays where the user was last', () => {
	const engines = [seat('front', 'a', false), seat('b1', 'b', true, 5), seat('b2', 'b', true, 1), seat('c', 'c', true, 3)];
	assert.deepEqual(stopTargets(engines, 'a'), ['b1', 'b2']);
	assert.deepEqual(stopTargets(engines, undefined), ['b1', 'b2']);
});

test('with nothing playing, Stop goes to the engines of the song in front', () => {
	const engines = [seat('front', 'a', false), seat('x', 'b', false)];
	assert.deepEqual(stopTargets(engines, 'a'), ['front']);
	assert.deepEqual(stopTargets(engines, undefined), []);
});

test('a stage whose song has no tab left is found', () => {
	const stages = [
		{ id: 1, song: 'a' },
		{ id: 2, song: 'b' },
	];
	assert.deepEqual(stagesWithoutTab(stages, new Set(['a'])), [2]);
	assert.deepEqual(stagesWithoutTab(stages, new Set(['a', 'b'])), []);
});
