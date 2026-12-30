// Cases for the search and the chips of the Browser, in search.ts. Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyUserIndex, firmwareItems, functionItem, readUserIndex, snippetItem, songItem, soundCode, soundItems, writeUserIndex } from './catalog.ts';
import { chipGroups, filterItems, groupItems, parseQuery, searchItems } from './search.ts';
import { knownCategory } from './catalog.ts';
import { must } from './must.ts';

const items = [
	...soundItems([
		{ name: 'rolandtr909_bd', type: 'sample', tag: 'drum-machines', count: 4 },
		{ name: 'rolandtr909_sd', type: 'sample', tag: 'drum-machines', count: 2 },
		{ name: 'linndrum_bd', type: 'sample', tag: 'drum-machines', count: 1 },
		{ name: 'sawtooth', type: 'synth', count: 1 },
		{ name: 'gm_acoustic_bass', type: 'soundfont', count: 3 },
		{ name: 'kick', type: 'sample', tag: 'local', count: 1 },
		{ name: 'vibefm1', type: 'firmware', count: 2, variations: ['obervave', 'sloop'] },
	]),
	...firmwareItems(
		[
			{ id: 'obervave', name: 'OBERVAVE', author: 'zvenson', from: 'cache', path: '.strdltn/cache/firmware/a/obervave.wasm', url: 'https://example.com/obervave.wasm' },
			{ id: 'sloop', name: 'SLOOP', from: 'folder', path: 'firmware/sloop.wasm' },
		],
		[
			{ id: 'echofield-vibe', name: 'ECHOFIELD', author: 'PhilipsKnobs', runtime: 'vibe', url: 'https://play.thefirmwarehub.com/firmware/echofield-vibe.wasm?v=1', order: 50 },
			{ id: 'felucca', name: 'Felucca', author: 'hub', runtime: 'fwsc', url: 'https://thefirmwarehub.com/fw/felucca.fwsc', order: 100 },
		],
		['obervave', 'sloop'],
		{ 'firmware:obervave': 'https://pictures/obervave.png' },
	),
	snippetItem({ name: 'bass/acid-303', folder: 'bass', title: 'Acid bass line', category: 'bass', fields: [{ name: 'tags', value: 'acid, 303' }], code: 'note("c2")' }, 'lib/bass/acid-303.strudel'),
	songItem('examples/01-chords.strudel'),
];
const user = emptyUserIndex();
const find = (query: string, extra: Partial<Parameters<typeof filterItems>[1]> = {}) =>
	filterItems(items, { query, category: 'all', chips: [], ...extra }, user).map((item) => item.id);

test('a query: words and #tags', () => {
	assert.deepEqual(parseQuery('  909 #Kick  '), { words: ['909'], tags: ['kick'] });
});

test('every word must match, in the name, the text or a tag', () => {
	assert.deepEqual(find('909 kick'), ['sound:rolandtr909_bd']);
	assert.deepEqual(find('bass'), ['sound:gm_acoustic_bass', 'snippet:bass/acid-303']);
	assert.deepEqual(find('#kick'), ['sound:rolandtr909_bd', 'sound:linndrum_bd', 'sound:kick']);
	assert.deepEqual(find('chords'), ['song:examples/01-chords.strudel']);
	assert.deepEqual(find('obervave'), ['firmware:obervave']);
	// A firmware's author finds it in Plugins only.
	assert.deepEqual(find('zvenson'), []);
	assert.deepEqual(find('zvenson', { category: 'plugins' }), ['firmware:obervave']);
});

/** A small Library with what the searches of a beginner meet. */
const library = [
	...soundItems([
		...['ajkpercusyn_bd', 'rolandtr909_bd', 'tr909_bd', 'rolandtr909_hh', 'rolandtr808_bd', 'yamahatg33_bd', 'yamahatg33_cb', 'rhodespolaris_sd'].map((name) => ({ name, type: 'sample', tag: 'drum-machines', count: 2, urls: [`https://pack/${name.replace(/^tr/, 'rolandtr')}.wav`] })),
		...['808', 'bass', 'bass1', 'clubkick', 'hh27'].map((name) => ({ name, type: 'sample', count: 1 })),
		...['gm_acoustic_bass', 'gm_bassoon', 'gm_epiano1', 'gm_voice_oohs', 'gm_pad_warm', 'gm_lead_2_sawtooth'].map((name) => ({ name, type: 'soundfont', count: 1 })),
		...['sawtooth', 'saw', 'supersaw'].map((name) => ({ name, type: 'synth', count: 1 })),
	]),
	snippetItem({ name: 'bass/acid', folder: 'bass', title: 'Acid bass line', category: 'bass', fields: [], code: 'note("c2").s("sawtooth").lpf(400).room(.2).delay(.3)' }),
	functionItem({ name: 'lpf', synonyms: ['cutoff', 'ctf', 'lp'], description: 'Applies the cutoff frequency of the low-pass filter.' }),
	functionItem({ name: 'applyGradualLowpass', description: 'Applies a gradual lowpass.' }),
	functionItem({ name: 'room', description: 'Sets the level of reverb.' }),
	functionItem({ name: 'delay', description: 'Sets the level of the delay signal.' }),
];
const first = (query: string, count = 3) => searchItems(library, { query, category: 'all', chips: [] }, user).items.slice(0, count).map((item) => item.id.replace(/^\w+:/, ''));

test('a search is ranked: the exact name, names that start with it, words, tags, then what is written about it', () => {
	assert.deepEqual(first('lpf', 1), ['lpf']);
	assert.deepEqual(first('lowpass', 1), ['lpf']);
	assert.deepEqual(first('delay', 1), ['delay']);
	assert.deepEqual(first('reverb', 1), ['room']);
	assert.deepEqual(first('bass'), ['bass', 'bass1', 'gm_acoustic_bass']);
	assert.deepEqual(first('saw'), ['saw', 'sawtooth', 'gm_lead_2_sawtooth']);
});

test('drums are found by their words, the machines people know first', () => {
	assert.deepEqual(first('kick'), ['rolandtr909_bd', 'rolandtr808_bd', 'ajkpercusyn_bd']);
	assert.deepEqual(first('kicks'), first('kick'));
	assert.deepEqual(first('hi hat'), ['rolandtr909_hh']);
	assert.deepEqual(first('TR-909'), ['rolandtr909_bd', 'rolandtr909_hh']);
	assert.deepEqual(first('909 kick'), ['rolandtr909_bd']);
	assert.deepEqual(first('an 808', 2), ['808', 'rolandtr808_bd']);
});

test('words nothing is called by: the same thing under its name here, the nearest word, the best of several', () => {
	assert.deepEqual(first('vocal'), ['gm_voice_oohs']);
	assert.deepEqual(first('rhodes', 1), ['gm_epiano1']);
	const close = searchItems(library, { query: 'dealy', category: 'all', chips: [] }, user);
	assert.deepEqual([close.how, close.words, close.items[0]?.label], ['close', ['delay'], 'delay']);
	const some = searchItems(library, { query: 'warm bass', category: 'all', chips: [] }, user);
	assert.deepEqual([some.how, some.items[0]?.label, some.items.some((item) => item.label === 'gm_pad_warm')], ['some', 'bass', true]);
	assert.deepEqual(searchItems(library, { query: 'zzzz', category: 'all', chips: [] }, user), { items: [] });
});

test('a drum machine is there once, by the name on it; its short name finds it and brings its colors', () => {
	const kicks = library.filter((item) => item.id.endsWith('909_bd'));
	assert.deepEqual(kicks.map(({ id, aliases, groupLabel, names }) => ({ id, aliases, groupLabel, names })), [{ id: 'sound:rolandtr909_bd', aliases: ['sound:tr909_bd'], groupLabel: 'Roland TR-909', names: ['Kick'] }]);
	// Another kit that is called so too has other files.
	const kits = soundItems(['rolandtr909_bd', 'tr909_bd'].map((name) => ({ name, type: 'sample', tag: 'drum-machines', count: 1, urls: [`https://pack/${name}.wav`] })));
	assert.deepEqual(kits.map(({ id }) => id), ['sound:rolandtr909_bd', 'sound:tr909_bd']);
	const mine = readUserIndex({ items: { 'sound:tr909_bd': { colors: [1] } } });
	assert.deepEqual(filterItems(library, { query: '', category: 'all', chips: [], color: 1 }, mine).map((item) => item.id), ['sound:rolandtr909_bd']);
});

test('categories and places', () => {
	assert.deepEqual(find('', { category: 'drums' }), ['sound:rolandtr909_bd', 'sound:rolandtr909_sd', 'sound:linndrum_bd']);
	assert.deepEqual(find('', { category: 'fm1' }), [
		'firmware:obervave',
		'firmware:sloop',
		'firmware:shrub-midi',
		'firmware:fm1-stock',
		'firmware:echofield-vibe',
		'firmware:felucca',
	]);
	// Plugins, the parent, shows what FM-1 Synths holds.
	assert.deepEqual(find('', { category: 'plugins' }), [
		'firmware:obervave',
		'firmware:sloop',
		'firmware:shrub-midi',
		'firmware:fm1-stock',
		'firmware:echofield-vibe',
		'firmware:felucca',
	]);
	assert.deepEqual(find('', { place: 'project', category: 'samples' }), ['sound:kick']);
});

test('chips: any of a group, every group', () => {
	assert.deepEqual(find('', { chips: ['Drums/Kick', 'Drums/Snare'] }).length, 4);
	assert.deepEqual(find('', { chips: ['Drums/Kick', 'Maker/Roland'] }), ['sound:rolandtr909_bd']);
});

test('colors and user tags come from the project file', () => {
	const mine = readUserIndex({ items: { 'sound:sawtooth': { colors: [1], tags: ['Tag/lead'] } } });
	assert.deepEqual(filterItems(items, { query: '', category: 'all', chips: [], color: 1 }, mine).map((i) => i.id), ['sound:sawtooth']);
	assert.deepEqual(filterItems(items, { query: '#lead', category: 'all', chips: [] }, mine).map((i) => i.id), ['sound:sawtooth']);
});

test('the project file: lenient on read, small on write', () => {
	const read = readUserIndex({ colorNames: ['Mine'], items: { a: { colors: [] }, b: { colors: [3, 1] } } });
	assert.equal(read.colorNames[0], 'Mine');
	assert.equal(read.colorNames[1], 'Orange');
	const written = JSON.parse(writeUserIndex(read));
	assert.deepEqual(written.items, { b: { colors: [1, 3] } });
	assert.deepEqual(readUserIndex('nonsense').items, {});
	// Song data lives in the song: a `songs` entry of an older build is not read and not written back.
	assert.equal('songs' in JSON.parse(writeUserIndex(readUserIndex({ songs: { 'b.strudel': { macros: [] } } }))), false);
});

test('chips of the items in view, without a group that says nothing', () => {
	const drums = filterItems(items, { query: '', category: 'drums', chips: [] }, user);
	const groups = chipGroups(drums, user, ['Drums', 'Maker', 'Source']);
	assert.deepEqual(groups.map((g) => g.group), ['Drums', 'Maker']);
	assert.deepEqual(must(groups[0], 'groups[0]').chips, [{ tag: 'Drums/Kick', count: 2 }, { tag: 'Drums/Snare', count: 1 }]);
});

test('results under their headings: the bank, with its .bank() button', () => {
	const drums = filterItems(items, { query: '', category: 'drums', chips: [] }, user);
	const groups = groupItems(drums, false);
	assert.deepEqual(groups.map((g) => [g.label, g.insert, g.items.map((i) => i.label)]), [
		['LinnDrum', '.bank("linndrum")', ['bd']],
		['Roland TR-909', '.bank("rolandtr909")', ['bd', 'sd']],
	]);
});

test('insert as code: s() with .bank(), a note for pitched sounds', () => {
	const code = (id: string, index?: number) => soundCode(items.find((item) => item.id === id)!, index);
	assert.deepEqual(code('sound:rolandtr909_bd'), { code: 's("bd").bank("rolandtr909")', name: 'rolandtr909_bd', short: 'bd', bank: 'rolandtr909' });
	assert.deepEqual(code('sound:rolandtr909_bd', 2), { code: 's("bd:2").bank("rolandtr909")', name: 'rolandtr909_bd:2', short: 'bd:2', bank: 'rolandtr909' });
	assert.deepEqual(code('sound:kick'), { code: 's("kick")', name: 'kick' });
	assert.deepEqual(code('sound:sawtooth'), { code: 'note("c3").s("sawtooth")', name: 'sawtooth' });
	assert.deepEqual(code('sound:gm_acoustic_bass', 1), { code: 'note("c3").s("gm_acoustic_bass:1")', name: 'gm_acoustic_bass:1' });
});

test('a firmware row: its own line, a test note by its position in the engine, Installed', () => {
	const ob = items.find((item) => item.id === 'firmware:obervave')!;
	assert.equal(ob.insert, '$: note("c2 eb2 g2 bb2").s("vibefm1:obervave")');
	assert.equal(ob.group, 'Installed');
	assert.equal(ob.image, 'https://pictures/obervave.png');
	assert.equal(ob.url, 'https://example.com/obervave.wasm');
	assert.deepEqual([ob.sound, ob.index], ['vibefm1', 0]);
	assert.equal(items.find((item) => item.id === 'firmware:sloop')!.index, 1);
	const echo = items.find((item) => item.id === 'firmware:echofield-vibe')!;
	assert.deepEqual([echo.group, echo.available, echo.insert, echo.sound], ['Available', true, undefined, 'vibefm1']);
	// The firmware host itself is no row of its own any more.
	assert.equal(items.some((item) => item.id.startsWith('sound:vibefm1')), false);
});

test('a group picked in the tree: only its rows', () => {
	assert.deepEqual(find('', { category: 'fm1', group: 'Available' }), ['firmware:echofield-vibe', 'firmware:felucca']);
	assert.deepEqual(find('', { category: 'fm1', group: 'Installed' }), ['firmware:obervave', 'firmware:sloop', 'firmware:shrub-midi', 'firmware:fm1-stock']);
	assert.deepEqual(find('', { category: 'drums', group: 'linndrum' }), ['sound:linndrum_bd']);
});

test('Installed before Available, whatever the names', () => {
	const groups = groupItems(items.filter((item) => item.kind === 'firmware'), false);
	assert.deepEqual(groups.map((g) => g.label), ['Installed', 'Available']);
});

test('categories of earlier versions', () => {
	assert.equal(knownCategory('instruments'), 'fm1');
	assert.equal(knownCategory('firmware'), 'fm1');
	assert.equal(knownCategory('fm1live'), 'fm1');
	assert.equal(knownCategory('drums'), 'drums');
	assert.equal(knownCategory('nonsense'), 'all');
});

test('outside Plugins a firmware shows only for its exact name; in Plugins it matches fuzzily and by its description', () => {
	const hub = firmwareItems([], [{ id: 'dark-1', name: 'DARK-1', author: 'Polystellarflow', description: 'dark techno to dark ambient, demonic choirs', url: 'https://example.com/dark1.wasm', order: 1 }]);
	const all = [...items, ...hub];
	const search = (query: string, category: 'all' | 'plugins' | 'fm1') => filterItems(all, { query, category, chips: [] }, user).map((item) => item.id);
	assert.ok(!search('techno', 'all').includes('firmware:dark-1'));
	assert.ok(!search('demo', 'all').includes('firmware:dark-1'));
	assert.ok(!search('dark', 'all').includes('firmware:dark-1'));
	assert.ok(search('dark-1', 'all').includes('firmware:dark-1'));
	assert.ok(search('Dark 1', 'all').includes('firmware:dark-1'));
	assert.ok(search('drk1', 'plugins').includes('firmware:dark-1'));
	assert.ok(search('techno', 'fm1').includes('firmware:dark-1'));
	assert.ok(!search('zzz', 'plugins').includes('firmware:dark-1'));
	// Other items still match anywhere in their text.
	assert.ok(search('acid', 'all').includes('snippet:bass/acid-303') || search('acid', 'all').some((id) => id.includes('acid')));
});
