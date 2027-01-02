import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SurfaceController, type SurfaceHost } from './controller.ts';
import type { SurfaceRack } from './surfaceRack.ts';
import { keyLights, padNote, stepAt, stepLights, surfaceScale, type SurfaceSteps } from './notePads.ts';
import type { ClipEdits, ClipPlace } from './clipPads.ts';
import { drumLights } from './drumPads.ts';
import { push } from './push.ts';
import { noteSteps, noteVelocities } from './noteSteps.ts';
import { mutedNotes, noteStepControls, turnedNotes } from './stepControls.ts';
import { StepPages } from './stepPages.ts';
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

function onPush(part: Partial<SurfaceRack>, clipEdits?: ClipEdits) {
	const calls: string[] = [];
	const flashes: string[] = [];
	const rack: SurfaceRack = {
		front: 'devices', show: () => {}, devices: () => undefined, pick: () => {}, open: () => {}, bypass: () => {}, bank: () => {}, page: () => {}, setControl: () => {}, songHas: () => false,
		pads: () => undefined, hit: (sound) => void calls.push(`hit ${sound}`), pickPad: () => {}, changePad: () => {},
		setNotes: (on) => void calls.push(`notes ${on}`), key: (note, on) => void calls.push(`${note} ${on ? 'on' : 'off'}`), step: (step) => void calls.push(`step ${step}`), record: () => void calls.push('record'),
		...part,
	};
	const host: SurfaceHost = {
		rack,
		...(clipEdits ? { clipEdits } : {}),
		session: () => ({ key: 'song', playing: false, parts: [{ name: 'bass', muted: false }], rows: [{ label: 'A', section: 0 }, { label: 'B', section: 1 }], cells: [[]], scene: -1, launches: new Map(), launchRows: new Map() }),
		launchScene: () => {}, launchPart: () => void calls.push('launch'), transport: () => {}, level: () => ({ kind: 'slider', value: 0.5, min: 0, max: 1 }), setLevel: () => {}, waiting: () => {}, say: () => {}, flash: (text) => void flashes.push(text), ringMoved: () => void calls.push('ring'),
	};
	const device = new SimulatedPush();
	const controller = new SurfaceController(push('Push 3'), (messages) => messages.forEach((m) => device.receive(m)), host, () => 0);
	controller.start();
	return { device, calls, flashes, hand: (messages: number[][]) => messages.forEach((m) => controller.receive(m)) };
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

test('Push: the display says what a button just set', () => {
	const melody = onPush({ notes: true, keys: () => ({ part: 'bass', ...MINOR }) });
	melody.hand([...melody.device.button(55), ...melody.device.button(31)]);
	assert.match(melody.flashes[0] ?? '', /^Play [A-G]#?\d to [A-G]#?\d$/);
	assert.equal(melody.flashes[1], 'Melodic Sequencer');
	const drums = onPush({ ...drumsOf(16), setGrid: () => {} });
	drums.hand([...drums.device.button(31), ...drums.device.button(42)]);
	assert.deepEqual(drums.flashes, ['16 Velocities', 'Steps: 1/32']);
	const made: string[] = [];
	const rhythm = onPush({ ...drumsOf(16), setRhythm: ({ hits }, text) => void made.push(`${text} ${hits.join('')}`) });
	rhythm.hand([...rhythm.device.button(31), ...rhythm.device.button(31), ...rhythm.device.press(5, 6)]);
	assert.deepEqual([rhythm.flashes, made], [['16 Velocities', 'Rhythm Generator'], ['Density: 8 1010101010101010']]);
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
	assert.deepEqual(device.pads()[4]!.slice(4), [red, red, redLow, 0], 'a bar for each pad: those in sight, the rest of the loop, and after its end');
	hand([...device.press(6, 4), ...device.press(0, 0)]);
	assert.deepEqual([device.pads()[4]![4], device.pads()[4]![6]], [redLow, red]);
	assert.equal(device.pads()[2]![0], 0, 'the second page has 16 steps');
	hand([...device.button(44), ...device.press(0, 0), ...device.press(7, 4), ...device.press(7, 7)]);
	assert.deepEqual(calls, ['step 32', 'step 0', 'length 64'], 'a row is never longer than four bars of sixteenths');
});

test('Push: a second pad of the loop sets its end while the first is held, Delete ends it before the pad', () => {
	const lengths: number[] = [];
	const { device, hand } = onPush({ ...drumsOf(48), setLength: (length) => void lengths.push(length) });
	const [down = [], up = []] = device.press(4, 4);
	hand([down, ...device.press(5, 4), up, ...device.hold(118, true), ...device.press(7, 4), ...device.press(4, 4), ...device.hold(118, false)]);
	assert.deepEqual(lengths, [32, 48, 16]);
	hand([...device.press(5, 4), ...device.press(5, 4)]);
	assert.deepEqual(lengths.slice(3), [32], 'so does a double tap, where the loop then ends');
});

test('Push: Layout gives every pad to the drums, four for each sound, and back', () => {
	const hits: string[] = [];
	const pads = Array.from({ length: 16 }, (_, i) => ({ sound: `s${i}`, used: true }));
	const { device, hand } = onPush({ notes: true, pads: () => ({ part: 'drums', pads, steps: row(16) }), hit: (sound) => void hits.push(sound) });
	hand([...device.button(31), ...device.button(31), ...device.button(31), ...device.press(0, 7), ...device.press(1, 6), ...device.press(7, 7), ...device.press(7, 0)]);
	assert.deepEqual(hits, ['s0', 's0', 's3', 's15']);
	hand([...device.button(31), ...device.press(7, 0)]);
	assert.equal(hits.length, 4);
});

/** The drums of one sound, with what is asked of them. */
function onDrums() {
	const calls: string[] = [];
	const made = onPush({ ...drumsOf(16), hit: (sound, velocity) => void calls.push(`${sound} ${velocity}`), step: (step, velocity) => void calls.push(`step ${step} ${velocity}`) });
	const soft = (column: number, row: number) => made.device.press(column, row).map(([status = 0, note = 0, value = 0]) => [status, note, value && 64]);
	return { ...made, calls, soft };
}

test('Push: Accent is on until it is pressed, then a pad is as hard as the hand', () => {
	const { device, calls, hand, soft } = onDrums();
	hand([...soft(0, 7), ...device.button(57), ...soft(0, 7), ...soft(1, 0)]);
	assert.deepEqual(calls, ['bd 1', 'bd 0.5', 'step 1 0.5']);
});

test('Push: the 16 velocities are in place of the loop, for the sound in hand and its steps', () => {
	const { device, calls, hand, soft } = onDrums();
	hand([...device.button(31), ...device.press(4, 7), ...device.press(7, 4), ...device.press(7, 5), ...device.press(1, 0)]);
	assert.deepEqual(calls, ['bd 0.05', 'bd 1', 'bd 0.75', 'step 1 0.75']);
	hand([...device.button(31), ...soft(0, 7)]);
	assert.equal(calls.at(-1), 'bd 1', 'Accent, which would play them all alike, is back on after them');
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
	hand([...device.button(31), ...device.button(31), ...device.press(2, 0), ...device.press(1, 7), ...device.press(0, 1), ...device.press(0, 3)]);
	assert.deepEqual(calls, [`${root} at 2`, `${root + 2}`, `${root + 2} at 8`], 'a pad after the end of the clip does nothing');
	hand([...device.button(31), ...device.press(0, 0)]);
	assert.equal(calls.length, 4, 'and the whole of the pads are notes again');
});

test('Push: Quantize is the whole clip, or the sound of a pad while it is held', () => {
	const calls: string[] = [];
	const { device, hand } = onPush({ ...drumsOf(16), quantize: (only) => void calls.push(`quantize ${only}`), showSettings: (page) => void calls.push(`page ${page}`) });
	hand(device.button(116));
	hand([...device.hold(116, true), ...device.press(0, 7), ...device.hold(116, false)]);
	assert.deepEqual(calls, ['page quantize', 'page undefined', 'quantize undefined', 'page quantize', 'quantize bd', 'page undefined']);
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
	assert.equal(stepLights({ ...steps, recording: true }, undefined, GRID, 3.01)[0]?.color?.hex, '#ff0000', 'red while what is played goes in');
});

test('Push: a button held with a pad of the Drum Rack changes its sound and plays nothing', () => {
	const calls: string[] = [];
	const pads = ['bd', 'sd', 'hh'].map((sound) => ({ sound, used: true }));
	const { device, hand } = onPush({
		notes: true, pads: () => ({ part: 'drums', pads, steps: row(16) }), hit: (sound) => void calls.push(`hit ${sound}`),
		changePad: (sound, what) => void calls.push(`${what} ${sound}`), copyPad: (from, to) => void calls.push(`${from} to ${to}`), choosePad: (sound) => void calls.push(`choose ${sound}`), clip: (what) => void calls.push(what),
	});
	const held = (key: number, ...messages: number[][][]) => hand([...device.hold(key, true), ...messages.flat(), ...device.hold(key, false)]);
	held(60, device.press(1, 7));
	held(61, device.press(1, 7));
	held(118, device.press(1, 7));
	held(48, device.press(1, 7));
	held(88, device.press(0, 7), device.press(1, 7), device.press(2, 7));
	assert.deepEqual(calls.splice(0), ['mute sd', 'solo sd', 'row sd', 'choose sd', 'bd to sd', 'bd to hh']);
	held(88);
	assert.deepEqual(calls, ['duplicate'], 'Duplicate alone is the clip once more');
});

test('Push: the pads of a Drum Rack say what plays, what is silent and what is alone', () => {
	const sound = (name: string, more = {}) => ({ sound: name, used: true, ...more });
	const pads = [sound('bd', { row: { ...row(16), sound: 'bd' } }), sound('sd', { muted: true }), sound('hh', { soloed: true }), { sound: 'cp', used: false }];
	const hex = (position?: number) => drumLights({ part: 'drums', color: '#ff4032', pads }, GRID, () => false, position).filter(({ target }) => target.kind === 'pad' && target.row === 7).slice(0, 4).map(({ color }) => color && `${color.hex}${color.dim ? ' dim' : ''}`);
	assert.deepEqual(hex(), ['#ff4032', '#ffffff dim', '#3663fc', '#ff4032 dim']);
	assert.equal(hex(0.01)[0], '#00ff00');
	assert.equal(hex(0.1)[0], '#ff4032', 'a step without a hit');
});

test('Push: the buttons beside the steps set how long a step is, triplets use six columns', () => {
	const rates: number[] = [];
	let rate = 16;
	const { device, hand } = onPush({ notes: true, pads: () => ({ part: 'drums', pads: [{ sound: 'bd', used: true }], steps: { sound: 'bd', hits: Array<number>(rate).fill(0), rate } }), setGrid: (to) => void rates.push((rate = to)) });
	assert.equal(device.lights.get(43 - 3), 122, 'sixteenths are lit');
	hand(device.button(43 - 4));
	assert.deepEqual(rates, [12]);
	assert.deepEqual([device.lights.get(43 - 3), device.lights.get(43 - 4)], [123, 122]);
	assert.deepEqual(device.pads()[0]!.map((light) => light > 0), [true, true, true, true, true, true, false, false]);
});

test('Push: a step that is there goes out when its pad is let go, not when an encoder turned it', () => {
	const calls: string[] = [];
	let turned = false;
	const { device, hand } = onPush({ ...drumsOf(16), step: (step) => void calls.push(`step ${step}`), holdStep: (held) => (calls.push(held.length ? `on ${held.map(({ step }) => step).join()}` : 'off'), !held.length && turned) });
	const [down = [], up = []] = device.press(0, 0);
	hand([down]);
	assert.deepEqual(calls.splice(0), ['on 0']);
	hand([up]);
	assert.deepEqual(calls.splice(0), ['off', 'step 0']);
	turned = true;
	hand([down, up, ...device.press(1, 0)]);
	assert.deepEqual(calls, ['on 0', 'off', 'step 1', 'on 1', 'off'], 'a new step comes at once');
	calls.length = 0;
	turned = false;
	const [other = [], otherUp = []] = device.press(4, 0);
	hand([down, other, up, otherUp]);
	assert.deepEqual(calls, ['on 0', 'on 0,4', 'on 4', 'step 0', 'off', 'step 4'], 'two fingers take out both of theirs');
});

test('Push: the second layout of a melody is a grid, a row for each note of the scale', () => {
	const calls: string[] = [];
	const { device, hand } = onPush({
		notes: true, keys: () => ({ part: 'bass', ...MINOR }),
		keySteps: (note) => ({ sound: `${note}`, hits: Array.from({ length: 16 }, (_, i) => (i === 9 ? 1 : 0)), rate: 16 }), keyStep: (note, step) => void calls.push(`${note} at ${step}`), holdStep: () => false,
	});
	const root = MINOR.scale.root - 12;
	hand([...device.button(31), ...device.press(2, 7), ...device.press(0, 5), ...device.button(63), ...device.press(2, 7)]);
	assert.deepEqual(calls, [`${root} at 2`, `${root + 3} at 0`, `${root} at 10`], 'Page shows the next eight steps');
	assert.equal(device.pads()[7]![1], 122, 'the note of step 10');
});

test('the steps in sight follow the song until a hand picks a page', () => {
	const pages = new StepPages();
	const steps: SurfaceSteps = { sound: 'bd', hits: Array<number>(64).fill(0), rate: 16 };
	assert.deepEqual([pages.at('bd', steps, 32, 0.5), pages.at('bd', steps, 32, 2.5)], [0, 1]);
	pages.pick('bd', 0);
	assert.deepEqual([pages.at('bd', steps, 32, 2.5), pages.at('sd', steps, 32, 2.5)], [0, 1], 'another sound follows');
	pages.pick('bd', 0);
	assert.equal(pages.at('bd', steps, 32, 2.5), 1, 'the same page again follows too');
});

test('a turn on a held step changes that note alone', () => {
	const note = (start: number, pitch: number) => ({ start, length: 1 / 16, pitch, velocity: 1, chance: 1 });
	const notes = turnedNotes([note(0, 60), note(0, 64), note(0.25, 60)], [{ pitch: 60, step: 4 }], 16, new Map([['length', 3], ['chance', 0.5]]));
	assert.deepEqual(notes.map(({ length, chance }) => [length * 16, chance]), [[1, 1], [1, 1], [3, 0.5]]);
	assert.deepEqual(noteStepControls('step', undefined, { rate: 16, step: 4, room: 12 }, new Map()).map(({ text }) => text), ['1 step', '100%', '100%', '0%']);
});

test('a nudged note stays the note of its step, and none goes over a bar line', () => {
	const note = (start: number) => ({ start, length: 1 / 16, pitch: 60, velocity: 1, chance: 1 });
	const steps = [0, 4].map((step) => ({ pitch: 60, step }));
	const early = turnedNotes([note(0), note(0.25)], steps, 16, new Map([['nudge', -0.25]]));
	assert.deepEqual(early.map(({ start }) => start * 16), [0, 3.75]);
	assert.deepEqual(noteSteps(early, 60, 1).flatMap((hit, step) => (hit ? [step] : [])), [0, 4]);
	assert.deepEqual(turnedNotes(early, steps, 16, new Map([['nudge', 0.5]])).map(({ start }) => start * 16), [0.5, 4.5]);
	assert.deepEqual(noteSteps([note(15.9 / 16)], 60, 2).indexOf(1), 15, 'not the first step of the next bar');
	assert.equal(noteStepControls('step', early[1], { rate: 16, step: 4, room: 12 }, new Map()).at(-1)?.text, '-25%');
	assert.equal(noteStepControls('step', early[0], { rate: 16, step: 0, room: 16 }, new Map()).at(-1)?.range.min, 0);
});

test('a muted note is there, silent and white, and comes back', () => {
	const notes = [{ start: 0.25, length: 1 / 16, pitch: 60, velocity: 0.6, chance: 1 }];
	const silent = mutedNotes(notes, { pitch: 60, step: 4 }, 16);
	assert.deepEqual([noteSteps(silent, 60, 1)[4], noteVelocities(silent, 60, 1)[4]], [1, 0]);
	assert.equal(mutedNotes(silent, { pitch: 60, step: 4 }, 16)[0]?.velocity, 1);
	const lights = stepLights({ sound: '60', hits: noteSteps(silent, 60, 1), velocity: noteVelocities(silent, 60, 1), rate: 16 }, '#ff0000', GRID, undefined);
	assert.deepEqual(lights.find(({ target }) => target.kind === 'pad' && target.column === 4 && target.row === 0)?.color, { hex: '#ffffff' });
});

test('Push: Mute held with a step silences that step, and nothing with an empty one', () => {
	const calls: string[] = [];
	const { device, calls: others, hand } = onPush({ ...drumsOf(16), muteStep: ({ step }) => void calls.push(`mute ${step}`) });
	hand([...device.hold(60, true), ...device.press(0, 0), ...device.press(1, 0), ...device.hold(60, false)]);
	assert.deepEqual([calls, others], [['mute 0'], []]);
});

test('Push: a button held with pads of the Session edits their clips and starts none', () => {
	const calls: string[] = [];
	const at = ({ column, row }: ClipPlace) => `${column}/${row}`;
	const { device, calls: launched, hand } = onPush({ clip: (what) => void calls.push(what) }, { remove: (place) => void calls.push(`remove ${at(place)}`), copy: (from, to) => void calls.push(`${at(from)} to ${at(to)}`), select: (place) => void calls.push(`select ${at(place)}`), scene: (edit, row) => void calls.push(`${edit} scene ${row}`) });
	hand([...device.hold(118, true), ...device.press(0, 0), ...device.hold(118, false), ...device.hold(48, true), ...device.press(0, 1), ...device.hold(48, false)]);
	hand([...device.hold(88, true), ...device.press(0, 0), ...device.press(0, 1), ...device.hold(88, false)]);
	assert.deepEqual([calls.splice(0), launched], [['remove 0/0', 'select 0/1', '0/0 to 0/1'], []]);
	for (const held of [118, 88, 87]) hand([...device.hold(held, true), ...device.button(43 - 1), ...device.hold(held, false)]);
	assert.deepEqual(calls.splice(0), ['delete scene 1', 'duplicate scene 1', 'new scene 1'], 'and the clip in front is not made once more, nor a new one');
	hand(device.button(87));
	assert.deepEqual(calls, ['new'], 'New by itself is a clip');
});

test('Push: with Repeat lit the buttons beside the pads are its rate, and a pad plays as before', () => {
	const rates: number[] = [];
	const { device, calls, flashes, hand } = onPush({ ...drumsOf(16), setGrid: (to) => void rates.push(to) });
	hand(device.button(56));
	assert.deepEqual([device.lights.get(43 - 3), device.lights.get(43)], [11, 123], 'a sixteenth is green');
	hand(device.button(43));
	assert.deepEqual([flashes, rates], [['Repeat: 1/32t'], []], 'the steps stay as long as they are');
	hand(device.press(0, 7));
	assert.deepEqual(calls.filter((call) => call.startsWith('hit')), ['hit bd']);
	hand([...device.button(56), ...device.button(43)]);
	assert.deepEqual(rates, [48], 'and with Repeat off they are for the steps again');
});
