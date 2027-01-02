import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type CatalogItem, soundItems } from '../catalog.ts';
import { type AddChoice, addTree, instruments, songTree, swapTree, variationTree } from './addTree.ts';
import { SurfaceController, type SurfaceHost } from './controller.ts';
import { type MenuEntry, SurfaceMenu } from './menu.ts';
import { MenuHand } from './menuHand.ts';
import { push } from './push.ts';
import { ScreenPainter } from './screen/draw.ts';
import { menuPage } from './screen/menuPage.ts';
import { SimulatedPush } from './simulator.ts';

const ITEMS = soundItems([
	...['bd', 'sd', 'hh'].map((name) => ({ name: `RolandTR909_${name}`, type: 'sample', tag: 'drum-machines', count: 1 })),
	...['bd', 'sd'].map((name) => ({ name: `AkaiLinn_${name}`, type: 'sample', tag: 'drum-machines', count: 1 })),
	...['sawtooth', 'sine', 'supersaw'].map((name) => ({ name, type: 'synth', count: 1 })),
	...['gm_acoustic_bass', 'gm_violin', 'gm_trumpet'].map((name) => ({ name, type: 'soundfont', count: 1 })),
]);
const ADDABLE = [
	{ kind: 'lpf', title: 'Low-pass', section: 'audio' as const },
	{ kind: 'room', title: 'Reverb', section: 'audio' as const },
];
const labels = (entries: readonly MenuEntry<AddChoice>[]) => entries.map(({ label }) => label);
const numbers: MenuEntry<number>[] = Array.from({ length: 20 }, (_, i) => ({ label: `${i}`, choice: i }));

test('a list turns over by eight, and the mark stays inside it', () => {
	const menu = new SurfaceMenu('Numbers', numbers);
	assert.equal(menu.turn(-1), false);
	menu.turn(7);
	assert.deepEqual([menu.at, menu.first], [7, 0]);
	menu.turn(1);
	assert.deepEqual([menu.at, menu.first], [8, 8]);
	menu.turn(99);
	assert.deepEqual([menu.at, menu.first], [19, 16]);
	assert.equal(menu.pick(6), undefined, 'no entry over this button');
	assert.equal(menu.pick(1), undefined, 'the first press marks');
	assert.equal(menu.pick(1), 17, 'the second one chooses');
});

test('a list opens at once, and the way back finds the mark where it was', () => {
	const menu = new SurfaceMenu<number>('Top', [{ label: 'a', choice: 1 }, { label: 'b', entries: () => numbers }, { label: 'c', entries: () => [] }]);
	assert.equal(menu.pick(1), undefined);
	assert.deepEqual([menu.path, menu.at], [['Top', 'b'], 0]);
	assert.equal(menu.back(), true);
	assert.equal(menu.at, 1);
	menu.pick(2);
	assert.equal(menu.press(), undefined, 'an empty list has nothing to choose');
	assert.equal(menu.back(), true);
	assert.equal(menu.back(), false);
});

test('the + has drums by maker, instruments by family, and the devices only with a part', () => {
	const source = { items: ITEMS, favorites: new Set<string>(), recent: [] };
	assert.deepEqual(labels(addTree(source)), ['Drums', 'Instruments', 'Audio', 'Samples', 'Snippets']);
	const full = addTree({ ...source, favorites: new Set([ITEMS[0]!.id]), part: { name: 'bass', addable: ADDABLE } });
	assert.deepEqual(labels(full), ['Drums', 'Instruments', 'Audio', 'On this part', 'Samples', 'Snippets', 'Favorites']);
	const drums = full[0]!.entries!();
	assert.equal(drums[0]!.label, 'Strudel drums');
	assert.ok(labels(drums).includes('Roland') && labels(drums).includes('Single sounds'), labels(drums).join());
	const kit = drums.find(({ label }) => label === 'Roland')!.entries!()[0]!;
	assert.deepEqual([kit.label, kit.choice?.type === 'part' && kit.choice.part], ['TR-909', { kind: 'drums', bank: 'RolandTR909' }]);
	const families = labels(full[1]!.entries!());
	assert.ok(families.includes('Strings') && families.includes('Brass'), families.join());
	assert.ok(labels(full[3]!.entries!()).includes('Audio effects'));
	assert.ok(swapTree(ITEMS, 'drums').every(({ entries }) => entries), 'another kit, by maker');
});

/** A Push whose + button opens a menu over `entries`. */
function onPush(entries: MenuEntry<AddChoice>[]) {
	const calls: string[] = [];
	const menu = new MenuHand({
		tree: (which) => (which === 'add' ? { title: 'Add', entries } : { title: 'Swap', entries }),
		apply: (choice, which) => void calls.push(`${which} ${choice.type === 'effect' ? choice.kind : choice.type === 'newSong' ? 'new' : choice.item}`),
		preview: (item) => void calls.push(`hear ${item}`),
		say: (text) => void calls.push(text),
	});
	const host: SurfaceHost = {
		menu,
		session: () => ({ key: 'song', playing: false, parts: [{ name: 'bass', muted: false }], rows: [{ label: 'A', section: 0 }], cells: [[]], scene: -1, launches: new Map(), launchRows: new Map() }),
		launchScene: () => void calls.push('scene'),
		launchPart: () => {},
		transport: (action) => void calls.push(action),
		level: () => ({ kind: 'slider', value: 0.5, min: 0, max: 1 }),
		setLevel: () => void calls.push('level'),
		waiting: () => {},
		say: (text) => void calls.push(text),
		ringMoved: () => {},
	};
	const device = new SimulatedPush();
	const controller = new SurfaceController(push('Push 3'), (messages) => messages.forEach((m) => device.receive(m)), host, () => 0);
	controller.start();
	return { device, menu, calls, hand: (messages: number[][]) => messages.forEach((m) => controller.receive(m)) };
}

const line = (name: string): MenuEntry<AddChoice> => ({ label: name, choice: { type: 'line', item: name } });
const LINES = [...'abcdefghijkl'].map(line);
const [ADD, SWAP, UNDO, SHIFT, JOG, JOG_PRESS, JOG_LEFT, UP, DOWN, LEFT, RIGHT, SCENE] = [32, 33, 119, 49, 70, 94, 93, 46, 47, 44, 45, 43];

test('Push: the + opens the menu, the jog wheel chooses, and the menu closes', () => {
	const { device, menu, calls, hand } = onPush([{ label: 'letters', entries: () => LINES }]);
	hand(device.button(ADD));
	hand(device.button(JOG_PRESS));
	hand([[0xb0, JOG, 3], [0xb0, JOG, 127]]);
	assert.equal(menu.open?.menu.marked?.label, 'c');
	hand(device.button(JOG_PRESS));
	assert.deepEqual([calls, menu.open], [['add c'], undefined]);
	hand(device.button(ADD));
	hand(device.button(JOG_LEFT));
	assert.equal(menu.open, undefined, 'back from the first list closes');
});

test('Push: an encoder, the arrows and the buttons under the display move the mark', () => {
	const { device, menu, calls, hand } = onPush(LINES);
	const at = () => menu.open?.menu.marked?.label;
	hand(device.button(ADD));
	for (let i = 0; i < 20; i++) hand(device.level(0, 1));
	assert.equal(at(), 'c', 'twenty messages are two entries');
	hand(device.level(3, -10));
	assert.equal(at(), 'b');
	hand([...device.button(DOWN), ...device.button(DOWN), ...device.button(UP)]);
	assert.equal(at(), 'c');
	hand(device.button(RIGHT));
	assert.deepEqual(calls, [], 'the right arrow chooses nothing');
	hand(device.button(63));
	assert.equal(at(), 'k', 'Page is eight entries');
	hand([...device.button(20), ...device.button(20)]);
	assert.deepEqual(calls, ['add i'], 'and no level moved');
	hand([...device.button(ADD), ...device.button(LEFT)]);
	assert.equal(menu.open, undefined);
});

test('Push: Swap stays open, Preview is heard, and the rest of the surface plays on', () => {
	const { device, menu, calls, hand } = onPush(LINES);
	hand([...device.button(SWAP), ...device.button(DOWN)]);
	assert.deepEqual(calls, [], 'Preview is off at first');
	hand([...device.button(103), ...device.button(DOWN)]);
	assert.deepEqual(calls.splice(0), ['hear b', 'hear c']);
	hand(device.button(109));
	assert.deepEqual([calls.splice(0), menu.open?.which], [['swap c'], 'swap']);
	hand([...device.button(SCENE), ...device.button(UNDO), ...device.hold(SHIFT, true), ...device.button(UNDO), ...device.hold(SHIFT, false)]);
	assert.deepEqual(calls.splice(0), ['scene', 'undo', 'redo']);
	hand(device.button(102));
	assert.equal(menu.open, undefined);
});

test('Sets has a new song, the own ones and the demos, and works with no song open', () => {
	const song = (label: string, place: CatalogItem['place'], group: string): CatalogItem => ({ ...ITEMS[0]!, id: `song:${label}`, kind: 'song', category: 'songs', label, place, group });
	const tree = songTree([...ITEMS, song('mine', 'project', '.'), song('Acid techno', 'builtin', 'Examples')]);
	assert.deepEqual(labels(tree), ['New song', 'Your songs', 'Examples']);
	const { device, calls, hand } = onPush(tree);
	hand([...device.button(80), ...device.button(JOG_PRESS), ...device.button(82)]);
	assert.deepEqual(calls, ['sets new', 'save']);
});

test('the screen shows the path, the entries over their buttons and the marked one', () => {
	const { device, menu, hand } = onPush([{ label: 'letters', entries: () => LINES }]);
	hand([...device.button(ADD), ...device.button(JOG_PRESS), ...device.button(63)]);
	const view = menuPage(menu.open!);
	assert.ok(view.kind === 'page');
	assert.deepEqual([view.title, view.lower.map((name) => name?.text), view.big?.title], ['Add > letters', ['i', 'j', 'k', 'l', undefined, undefined, undefined, undefined], 'i']);
	assert.deepEqual(view.more, { left: true, right: false });
	const painter = new ScreenPainter();
	assert.notDeepEqual(painter.frame(view), painter.frame({ ...view, big: { title: 'other', line: '' } }));
});

test('Swap on a pad lists the samples of its drum, and an installed firmware is an instrument', () => {
	const item = (more: Partial<CatalogItem>): CatalogItem => ({ ...ITEMS[0]!, ...more });
	const kick = item({ id: 'sound:bd', kind: 'sound', label: 'bd', bank: 'RolandTR909', count: 3 });
	assert.deepEqual(labels(variationTree([kick], 'bd:2', 'RolandTR909')), ['bd', 'bd:1', 'bd:2']);
	assert.deepEqual(variationTree([{ ...kick, count: 1 }], 'bd', 'RolandTR909'), []);
	const firmware = item({ id: 'firmware:moog', kind: 'firmware', label: 'Moog', sound: 'vibefm1', runtime: 'vibe', url: 'https://x.org/moog.fwsc', available: false });
	const [moog] = instruments([firmware, { ...firmware, id: 'firmware:other', available: true }]).find(({ label }) => label === 'FM-1')!.entries!();
	assert.deepEqual(moog!.choice, { type: 'part', part: { kind: 'melody', sound: 'vibefm1:moog', load: 'https://x.org/moog.fwsc' }, item: 'firmware:moog' });
});
