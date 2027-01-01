import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addGroups, addPlace } from './addPlaces.ts';
import { must } from '../must.ts';
import { readRack } from './read.ts';

const addable = must(readRack('$a: s("bd")\n', 0), 'a rack').addable;

test('every device the Rack knows has a place, and only what the reference alone knows is under More', () => {
	assert.ok(addable.length > 100);
	assert.deepEqual(addable.filter((one) => addPlace(one).category === 'More').map(({ kind }) => kind), []);
});

test('a device has a name in words, in the group a hand looks in', () => {
	const place = (kind: string) => addPlace(must(addable.find((one) => one.kind === kind), kind));
	assert.deepEqual(place('djf'), { category: 'Audio effects', group: 'Filters', title: 'DJ filter' });
	assert.deepEqual(place('degradeBy'), { category: 'Pattern effects', group: 'Chance', title: 'degradeBy' });
	assert.deepEqual(place('euclid'), { category: 'Pattern effects', group: 'Rhythm', title: 'euclid' });
	assert.deepEqual(addPlace({ kind: 'acid()', title: 'acid(): a 303 sound as one word', section: 'other', group: 'Ready-made functions' }), { category: 'Shared devices', group: 'Ready-made functions', title: 'acid' });
});

test('no group is longer than five pages of a Push, and none is lost', () => {
	const groups = addGroups(addable);
	assert.equal(groups.flatMap(({ items }) => items).length, addable.length);
	for (const { group, items } of groups) assert.ok(items.length <= 40, `${group}: ${items.length}`);
	const audio = groups.filter(({ category }) => category === 'Audio effects').map(({ group }) => group);
	assert.deepEqual(audio, ['Filters', 'Drive', 'Space', 'Movement', 'Dynamics', 'Time and routing']);
	assert.equal(groups.find(({ group }) => group === 'Time')?.items[0]?.kind, 'fast');
});
