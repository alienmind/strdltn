import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type CatalogItem, soundItems } from './catalog.ts';
import { KINDS, kitButtons, recentItems, withRecent } from './picks.ts';

const names = ['RolandTR909_bd', 'RolandTR909_hh', 'RolandTR808_bd', 'AkaiMPC60_bd', 'AkaiMPC60_sd'];
const items: CatalogItem[] = soundItems([...names.map((name) => ({ name, type: 'sample', count: 1, tag: 'drum-machines' })), { name: 'sawtooth', type: 'synth', count: 1 }]);
const idOf = (part: string, bank?: string) => items.find((item) => item.label === part && (!bank || item.groupLabel?.includes(bank)))!.id;

test('the sound added last is in front, once', () => {
	assert.deepEqual(withRecent(['a', 'b'], 'b'), ['b', 'a']);
	assert.equal(withRecent(Array.from({ length: 30 }, (_, i) => `${i}`), 'x').length, 12);
	assert.deepEqual(recentItems(items, ['gone', idOf('sawtooth')]).map(({ label }) => label), ['sawtooth']);
});

test('the kits used last come before the usual ones, and only those there are', () => {
	assert.deepEqual(kitButtons(items, []).map(({ label }) => label), ['Roland TR-909', 'Roland TR-808']);
	assert.deepEqual(kitButtons(items, recentItems(items, [idOf('bd', 'MPC60')])).map(({ label }) => label), ['Akai MPC60', 'Roland TR-909', 'Roland TR-808']);
	assert.equal(new Set(KINDS.map(({ label }) => label)).size, KINDS.length);
});

test('a kit of the samples folder is a kit like the others', () => {
	const local = (name: string) => ({ name, type: 'sample', count: 2, tag: 'local' });
	const all = soundItems([{ name: 'RolandTR909_bd', type: 'sample', count: 1, tag: 'drum-machines' }, ...['mykit_bd', 'mykit_sd', 'mykit_loop', 'mykit_vox', 'deep_bd', 'choir_ah'].map(local)]);
	const of = (id: string) => all.find((item) => item.id === `sound:${id}`)!;
	assert.deepEqual(kitButtons(all, []).map(({ label }) => label), ['mykit', 'Roland TR-909']);
	assert.deepEqual([of('mykit_bd').bank, of('mykit_vox').bank, of('mykit_bd').label], ['mykit', 'mykit', 'bd']);
	assert.ok(of('mykit_bd').tags.includes('Drums/Kick') && of('mykit_loop').tags.includes('Drums/Loop'));
	assert.deepEqual(['deep_bd', 'choir_ah'].map((id) => [of(id).category, of(id).group]), [['samples', 'Local samples'], ['samples', 'Local samples']]);
	assert.ok(all.every(({ id, place }) => place === (id === 'sound:RolandTR909_bd' ? 'builtin' : 'project')));
});
