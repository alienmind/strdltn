import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SurfaceController, type SurfaceHost } from './controller.ts';
import type { SurfaceRack } from './surfaceRack.ts';
import { push } from './push.ts';
import { SimulatedPush } from './simulator.ts';

const [MUTE, SOLO, DELETE, LOCK, NOTE, SESSION, SECOND_PART] = [60, 61, 118, 83, 50, 51, 21];

/** Two parts, the first one in front. */
function onPush() {
	const calls: string[] = [];
	let notes = false;
	let now = 0;
	const rack = {
		front: 'devices', devices: () => undefined, pads: () => undefined, songHas: () => false,
		get notes() {
			return notes;
		},
		setNotes: (on: boolean) => void (notes = on),
		clip: (what: string) => void calls.push(what),
	} as unknown as SurfaceRack;
	const host = {
		rack,
		session: () => ({ key: 'song', playing: false, parts: [{ name: 'bass', muted: false }, { name: 'hats', muted: false }], rows: [{ label: 'A', section: 0 }], cells: [[], []], scene: -1, launches: new Map(), launchRows: new Map() }),
		selectedPart: () => 0,
		selectPart: (column: number) => void calls.push(`part ${column}`),
		switchPart: (column: number, button: string) => void calls.push(`${button} ${column}`),
		say: (text: string) => void calls.push(text), ringMoved: () => {}, launchPart: () => {},
	} as unknown as SurfaceHost;
	const device = new SimulatedPush();
	const controller = new SurfaceController(push('Push 3'), (messages) => messages.forEach((m) => device.receive(m)), host, () => now);
	controller.start();
	const hand = (messages: number[][], wait = 0) => {
		messages.forEach((m) => controller.receive(m));
		now += wait;
	};
	return { device, hand, pads: () => (notes ? 'notes' : 'session'), taken: () => calls.splice(0) };
}

test('Mute and Solo by themselves are for the part in front, held for the one that is pressed', () => {
	const { device, hand, taken } = onPush();
	hand([...device.button(MUTE), ...device.button(SOLO)]);
	assert.deepEqual(taken(), ['mute 0', 'solo 0']);
	hand([...device.hold(MUTE, true), ...device.button(SECOND_PART), ...device.hold(MUTE, false)]);
	assert.deepEqual(taken(), ['mute 1'], 'and not the part in front too');
	hand(device.hold(SOLO, true), 2);
	hand(device.hold(SOLO, false));
	assert.deepEqual(taken(), [], 'held and let go changes nothing');
});

test('Lock keeps Mute down until it or Mute is pressed again', () => {
	const { device, hand, taken } = onPush();
	hand([...device.hold(MUTE, true), ...device.button(LOCK), ...device.hold(MUTE, false), ...device.button(SECOND_PART), ...device.button(20)]);
	assert.deepEqual(taken(), ['mute 1', 'mute 0']);
	hand([...device.button(MUTE), ...device.button(SECOND_PART)]);
	assert.deepEqual(taken(), ['part 1'], 'Mute ends it and mutes nothing');
	hand([...device.hold(SOLO, true), ...device.button(LOCK), ...device.hold(SOLO, false), ...device.button(LOCK), ...device.button(SECOND_PART)]);
	assert.deepEqual(taken(), ['part 1']);
	hand(device.button(LOCK));
	assert.match(taken()[0] ?? '', /^hold Mute or Solo/);
});

test('Delete by itself empties the clip, with a finger on an encoder it does not', () => {
	const { device, hand, taken } = onPush();
	hand(device.button(DELETE));
	assert.deepEqual(taken(), ['empty']);
	hand([...device.hold(DELETE, true), [0x90, 0, 127], [0x90, 0, 0], ...device.hold(DELETE, false)]);
	assert.deepEqual(taken(), []);
});

test('Note and Session held are a look at the other pads', () => {
	const { device, hand, pads } = onPush();
	hand(device.hold(NOTE, true), 1);
	assert.equal(pads(), 'notes');
	hand(device.hold(NOTE, false));
	assert.equal(pads(), 'session');
	hand(device.button(NOTE), 1);
	assert.equal(pads(), 'notes', 'a short press stays');
	hand(device.hold(NOTE, true), 1);
	hand(device.hold(NOTE, false));
	assert.equal(pads(), 'notes', 'nothing to go back to');
	hand(device.hold(SESSION, true), 1);
	hand(device.hold(SESSION, false));
	assert.equal(pads(), 'notes');
});
