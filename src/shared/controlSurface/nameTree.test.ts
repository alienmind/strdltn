import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SurfaceController, type SurfaceHost } from './controller.ts';
import { MenuHand } from './menuHand.ts';
import { freeName, nameTree } from './nameTree.ts';
import { push } from './push.ts';
import { menuPage } from './screen/menuPage.ts';
import { SimulatedPush } from './simulator.ts';

const labels = (entries: readonly { label: string }[] | undefined) => entries?.map(({ label }) => label);

test('a name that is taken gets a number', () => {
	assert.equal(freeName('Drop', ['Intro']), 'Drop');
	assert.equal(freeName('Drop', ['Drop', 'Drop2']), 'Drop3');
});

test('a scene has names and a place, a part a color too, a clip a name alone', () => {
	const scene = nameTree({ kind: 'scene', label: 'A', taken: ['INTRO'], at: 0, count: 3 });
	assert.deepEqual(labels(scene), ['Name', 'Move down'], 'the first one cannot go up');
	assert.deepEqual(labels(scene[0]?.entries?.())?.slice(0, 2), ['INTRO2', 'VERSE']);
	assert.deepEqual(labels(nameTree({ kind: 'part', label: 'x', taken: [], at: 1, count: 3 })), ['Name', 'Color', 'Move left', 'Move right']);
	assert.deepEqual(labels(nameTree({ kind: 'clip', label: 'A', taken: [], at: 0, count: 1 })), ['Name']);
});

test('the name it has already is not offered', () => {
	const [name] = nameTree({ kind: 'scene', label: 'DROP', taken: [], at: 0, count: 1 });
	assert.ok(!labels(name?.entries?.())?.includes('DROP'));
});

const [SHIFT, SELECT, SESSION_SCENE, SECOND_PART, FIRST_ENTRY] = [49, 48, 43, 21, 20];

test('Shift with a scene, a part or a clip on a Push opens its list, and a choice is made once', () => {
	const calls: string[] = [];
	const menu = new MenuHand({ tree: () => ({ refused: 'no' }), apply: () => {}, preview: () => {}, say: () => {} });
	const host = {
		menu,
		session: () => ({ key: 'song', playing: false, parts: [{ name: 'bass', muted: false }, { name: 'hats', muted: false }], rows: [{ label: 'A', section: 0 }], cells: [[], []], scene: -1, launches: new Map(), launchRows: new Map() }),
		name: (place: object) => {
			calls.push(JSON.stringify(place));
			menu.show({ title: 'Name', entries: [{ label: 'Drop', choice: { type: 'name', name: 'Drop' } }] }, (choice) => calls.push(JSON.stringify(choice)));
		},
		flash: (text: string) => void calls.push(text),
		launchScene: () => void calls.push('launched'), selectPart: () => void calls.push('selected'), ringMoved: () => {}, launchPart: () => {}, say: (text: string) => void calls.push(text),
	} as unknown as SurfaceHost;
	const device = new SimulatedPush();
	const controller = new SurfaceController(push('Push 3'), (messages) => messages.forEach((m) => device.receive(m)), host);
	controller.start();
	const hand = (...messages: number[][]) => messages.forEach((m) => controller.receive(m));
	hand(...device.hold(SHIFT, true), ...device.button(SESSION_SCENE), ...device.hold(SHIFT, false));
	assert.deepEqual(calls.splice(0), ['{"row":0}'], 'and it does not play');
	const view = menu.open && menuPage(menu.open);
	assert.equal(view?.kind === 'page' && view.names[7]?.text, 'Set');
	hand(...device.button(FIRST_ENTRY));
	assert.deepEqual(calls.splice(0), ['{"type":"name","name":"Drop"}']);
	assert.equal(menu.open, undefined);
	hand(...device.hold(SHIFT, true), ...device.button(SECOND_PART), ...device.hold(SHIFT, false));
	assert.deepEqual(calls.splice(0), ['{"column":1}']);
	menu.close();
	hand(...device.hold(SELECT, true), ...device.button(SESSION_SCENE), ...device.hold(SELECT, false));
	assert.deepEqual(calls.splice(0), ['Scene A'], 'Select says its name');
});
