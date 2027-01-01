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

const row = (length: number) => ({ sound: 'bd', hits: Array.from({ length }, (_, i) => (i % 4 ? 0 : 1)), rate: 16 });
const drumsOf = (length: number): Partial<SurfaceRack> => ({ notes: true, pads: () => ({ part: 'drums', color: '#ff4032', pads: [{ sound: 'bd', used: true }], steps: row(length) }) });

test('Push: the pads at the bottom right are the loop of the sound, and show its later steps', () => {
	const calls: string[] = [];
	const { device, hand } = onPush({ ...drumsOf(48), step: (step) => void calls.push(`step ${step}`), setLength: (length) => void calls.push(`length ${length}`) });
	const [red, redLow] = [1, 65];
	assert.deepEqual([device.pads()[4]![4], device.pads()[6]![4], device.pads()[7]![4]], [red, redLow, 0], 'the steps in sight, the rest of the loop, and after its end');
	hand([...device.press(4, 6), ...device.press(0, 0)]);
	assert.deepEqual([device.pads()[4]![4], device.pads()[6]![4]], [redLow, red]);
	assert.equal(device.pads()[2]![0], 0, 'the second page has 16 steps');
	hand([...device.button(44), ...device.press(0, 0), ...device.press(7, 7)]);
	assert.deepEqual(calls, ['step 32', 'step 0', 'length 64']);
});

test('Push: a second pad of the loop sets its end while the first is held, Delete ends it before the pad', () => {
	const lengths: number[] = [];
	const { device, hand } = onPush({ ...drumsOf(16), setLength: (length) => void lengths.push(length) });
	const [down = [], up = []] = device.press(4, 4);
	hand([down, ...device.press(5, 4), up, ...device.hold(118, true), ...device.press(7, 4), ...device.press(4, 4), ...device.hold(118, false)]);
	assert.deepEqual(lengths, [8, 12, 4]);
});

test('Push: Layout gives every pad to the drums, four for each sound, and back', () => {
	const hits: string[] = [];
	const pads = Array.from({ length: 16 }, (_, i) => ({ sound: `s${i}`, used: true }));
	const { device, hand } = onPush({ notes: true, pads: () => ({ part: 'drums', pads, steps: row(16) }), hit: (sound) => void hits.push(sound) });
	hand([...device.button(31), ...device.press(0, 7), ...device.press(1, 6), ...device.press(7, 7), ...device.press(7, 0)]);
	assert.deepEqual(hits, ['s0', 's0', 's3', 's15']);
	hand([...device.button(31), ...device.press(7, 0)]);
	assert.equal(hits.length, 4);
});

test('Chromatic: a row is a fourth above the one below, and the notes outside the scale are dark', () => {
	const keys = { part: 'bass', chromatic: true, ...MINOR };
	const root = MINOR.scale.root - 12;
	assert.deepEqual([padNote(keys, 0, 0, 7, GRID), padNote(keys, 0, 1, 7, GRID), padNote(keys, 0, 0, 6, GRID)], [root, root + 1, root + 5]);
	const row = keyLights(keys, 0, GRID, new Set()).slice(56).map(({ color }) => !!color);
	assert.deepEqual(row, [true, false, true, true, false, true, false, true]);
});

test('Push: Layout puts the steps of the last note over a melody', () => {
	const calls: string[] = [];
	const { device, hand } = onPush({
		notes: true, keys: () => ({ part: 'bass', ...MINOR }), key: (note, on) => void (on && calls.push(`${note}`)),
		keySteps: (note) => ({ sound: `${note}`, hits: [1, ...Array<number>(15).fill(0)], rate: 16 }), keyStep: (note, step) => void calls.push(`${note} at ${step}`),
	});
	const root = MINOR.scale.root - 12;
	hand([...device.button(31), ...device.press(2, 0), ...device.press(1, 7), ...device.press(0, 1), ...device.press(0, 3)]);
	assert.deepEqual(calls, [`${root} at 2`, `${root + 2}`, `${root + 2} at 8`], 'a pad after the end of the clip does nothing');
	hand([...device.button(31), ...device.press(0, 0)]);
	assert.equal(calls.length, 4, 'and the whole of the pads are notes again');
});

test('Push: New, Duplicate and Capture are of the part in front', () => {
	const calls: string[] = [];
	const { device, hand } = onPush({ clip: (what) => void calls.push(what) });
	hand([...device.button(87), ...device.button(88), ...device.button(65)]);
	assert.deepEqual(calls, ['new', 'duplicate', 'capture']);
});

test('the step that plays counts from the launch of the clip', () => {
	const steps: SurfaceSteps = { sound: 'bd', hits: Array<number>(32).fill(0), rate: 16, from: 3 };
	const green = (position: number) => stepLights(steps, undefined, GRID, position).findIndex(({ color }) => color?.hex === '#00ff00');
	assert.deepEqual([green(2.5), green(3.01), green(4.01)], [-1, 0, 16]);
});
