import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SurfaceController, type SurfaceHost, type SurfaceRack } from './controller.ts';
import { keyLights, padNote, stepAt, stepLights, surfaceScale, type SurfaceSteps } from './notePads.ts';
import { push } from './push.ts';
import { SimulatedPush } from './simulator.ts';

const GRID = { columns: 8, rows: 8 };
const MINOR = { scale: surfaceScale('C:minor') };

test('the pads are the notes of the scale, a row three notes above the one below', () => {
	const row = (at: number) => Array.from({ length: 8 }, (_, column) => padNote(MINOR, 0, column, at, GRID));
	const root = MINOR.scale.root - 12;
	assert.deepEqual(row(7), [0, 2, 3, 5, 7, 8, 10, 12].map((step) => root + step));
	assert.equal(row(6)[0], root + 5);
	assert.equal(padNote(MINOR, 1, 0, 7, GRID), root + 12);
	assert.equal(padNote(MINOR, 9, 7, 0, GRID), undefined, 'no note above 127');
	assert.deepEqual(surfaceScale('no:such'), surfaceScale('C:major'));
});

test('the roots have the color of the part, and a note that is held is green', () => {
	const lights = keyLights({ part: 'bass', color: '#ff0000', ...MINOR }, 0, GRID, new Set([MINOR.scale.root]));
	const at = (column: number, row: number) => lights.find(({ target }) => target.kind === 'pad' && target.column === column && target.row === row)?.color;
	assert.deepEqual([at(0, 7), at(1, 7), at(7, 7)], [{ hex: '#ff0000' }, { hex: '#ffffff', dim: true }, { hex: '#00ff00' }]);
});

test('the steps of a sound are over its Drum Rack, with the one that plays', () => {
	const steps: SurfaceSteps = { sound: 'bd', hits: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], rate: 16 };
	assert.deepEqual([stepAt(steps, 0, 0, GRID), stepAt(steps, 7, 1, GRID), stepAt(steps, 0, 2, GRID), stepAt(steps, 0, 4, GRID)], [0, 15, undefined, undefined]);
	assert.equal(stepAt({ ...steps, hits: [] }, 7, 1, GRID), 15, 'a sound with no row has sixteen to start with');
	assert.equal(stepAt(steps, 0, 0, { columns: 8, rows: 2 }), undefined, 'no room for them on a small surface');
	const hex = stepLights(steps, '#ff0000', GRID, 3.0625 + 1e-9).slice(0, 5).map(({ color }) => color && `${color.hex}${color.dim ? ' dim' : ''}`);
	assert.deepEqual(hex, ['#ff0000', '#00ff00', '#ffffff dim', '#ffffff dim', '#ff0000']);
});

function onPush(part: Partial<SurfaceRack>) {
	const calls: string[] = [];
	const rack: SurfaceRack = {
		front: 'devices', show: () => {}, devices: () => undefined, pick: () => {}, open: () => {}, bypass: () => {}, bank: () => {}, page: () => {}, setControl: () => {}, songHas: () => false,
		pads: () => undefined, hit: (sound) => void calls.push(`hit ${sound}`), pickPad: () => {}, changePad: () => {},
		setNotes: (on) => void calls.push(`notes ${on}`), key: (note, on) => void calls.push(`${note} ${on ? 'on' : 'off'}`), step: (step) => void calls.push(`step ${step}`), record: () => void calls.push('record'),
		...part,
	};
	const host: SurfaceHost = {
		rack,
		session: () => ({ key: 'song', playing: false, parts: [{ name: 'bass', muted: false }], rows: [{ label: 'A', section: 0 }], cells: [[]], scene: -1, launches: new Map(), launchRows: new Map() }),
		launchScene: () => {}, launchPart: () => void calls.push('launch'), transport: () => {}, level: () => ({ kind: 'slider', value: 0.5, min: 0, max: 1 }), setLevel: () => {}, waiting: () => {}, say: () => {}, ringMoved: () => void calls.push('ring'),
	};
	const device = new SimulatedPush();
	const controller = new SurfaceController(push('Push 3'), (messages) => messages.forEach((m) => device.receive(m)), host, () => 0);
	controller.start();
	return { device, calls, hand: (messages: number[][]) => messages.forEach((m) => controller.receive(m)) };
}

test('Push: Note and Session change what the pads are, Record arms the part', () => {
	const { device, calls, hand } = onPush({});
	hand([...device.button(50), ...device.button(51), ...device.button(86)]);
	assert.deepEqual(calls, ['notes true', 'notes false', 'record']);
});

test('Push: a pad plays its note until it is let go, also when the octave changes meanwhile', () => {
	const { device, calls, hand } = onPush({ notes: true, keys: () => ({ part: 'bass', ...MINOR }) });
	const root = MINOR.scale.root - 12;
	const [down = [], up = []] = device.press(0, 7);
	hand([down]);
	assert.equal(device.pads()[7]![0], 11, 'green under the finger');
	hand([...device.button(55), up, down, up]);
	assert.deepEqual(calls, [`${root} on`, `${root} off`, `${root + 12} on`, `${root + 12} off`], 'and the frame of the Session stays');
});

test('Push: the pads over a Drum Rack are steps, the others are its sounds', () => {
	const { device, calls, hand } = onPush({ notes: true, pads: () => ({ part: 'drums', pads: [{ sound: 'bd', used: true }], steps: { sound: 'bd', hits: Array(16).fill(0) as number[], rate: 16 } }) });
	hand([...device.press(2, 0), ...device.press(0, 7), ...device.press(0, 2)]);
	assert.deepEqual(calls, ['step 2', 'hit bd']);
	assert.deepEqual([device.pads()[0]![0], device.pads()[2]![0]], [123, 0]);
});
