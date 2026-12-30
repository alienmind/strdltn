import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ArrangementTrack, Lane } from '../arrangement.ts';
import type { ClipLaunchView } from '../clipLaunch.ts';
import { SurfaceController, type SurfaceHost } from './controller.ts';
import { findSurfaces } from './detect.ts';
import { LAUNCHKEY_MK3 } from './launchkey.ts';
import { type Level, LevelControls } from './levels.ts';
import { paletteIndex } from './palette.ts';
import { push } from './push.ts';
import { clampRing, moveRing, newRing } from './ring.ts';
import type { SurfaceSession } from './sessionPads.ts';
import { SimulatedLaunchkey, SimulatedMidi, SimulatedPush, type SimulatedSurface } from './simulator.ts';
import { songLevels, surfaceSession, withTime } from './songSession.ts';
import { Surfaces } from './surfaces.ts';

const SECTIONS = ['INTRO', 'DROP', 'BREAK', 'OUTRO'].map((label, i) => ({ label, start: i * 2, cycles: 2 }));
const COLORS = ['#ff4040', '#40ff40', '#4060ff', '#ffe040'];

/** Ten parts over four sections of two bars. Part 1 rests in the first section. */
function song(): { tracks: ArrangementTrack[]; lanes: Lane[] } {
	const tracks: ArrangementTrack[] = Array.from({ length: 10 }, (_, i) => ({ name: `part${i + 1}`, color: COLORS[i % 4]!, label: `part${i + 1}`, muted: false, solo: false, from: 0 }));
	const lanes: Lane[] = tracks.map((track, i) => ({
		chain: track.name,
		clips: SECTIONS.flatMap((s, section) => (i === 1 && section === 0 ? [] : [{ section, start: s.start, bars: 2, density: [1, 1], notes: [], ticks: [0], pitched: false }])),
	}));
	return { tracks, lanes };
}

/** A song with the calls a surface makes on it. */
class FakeSong implements SurfaceHost {
	calls: string[] = [];
	levels: Level[] = Array.from({ length: 10 }, () => ({ kind: 'slider', value: 0.5, min: 0, max: 1 }));
	playing = true;
	launches: ClipLaunchView[] = [];
	rows = new Map<number, number>();
	cycle = 0;
	open = true;
	private readonly read = (({ tracks, lanes }) => surfaceSession('song', tracks, lanes, SECTIONS))(song());

	session(): SurfaceSession | undefined {
		if (!this.open) return undefined;
		return withTime(this.read, { playing: this.playing, clock: { cycle: this.cycle, cps: 0.5, at: 0 }, launches: this.launches, launchRows: this.rows }, 0);
	}
	launchScene = (section: number) => void this.calls.push(`scene ${section}`);
	launchPart: SurfaceHost['launchPart'] = (column, press, row) => void this.calls.push(`part ${column} ${JSON.stringify(press)} row ${row}`);
	transport = (action: string) => void this.calls.push(action);
	level = (column: number) => this.levels[column]!;
	setLevel = (column: number, value: number) => {
		this.calls.push(`level ${column} ${value}`);
		this.levels[column] = { kind: 'slider', value, min: 0, max: 1 };
	};
	waiting = (column: number, value: number | undefined) => void (value !== undefined && this.calls.push(`waiting ${column}`));
	say = (text: string) => void this.calls.push(`say ${text}`);
	ringMoved = () => void this.calls.push('ring');
	taken(): string[] {
		return this.calls.splice(0);
	}
}

function connect(device: SimulatedSurface, profile = LAUNCHKEY_MK3) {
	const host = new FakeSong();
	const controller = new SurfaceController(profile, (messages) => messages.forEach((m) => device.receive(m)), host, () => 0);
	controller.start();
	const hand = (messages: number[][]) => messages.forEach((m) => controller.receive(m));
	return { host, controller, hand };
}

test('the ring moves by one or by a grid and stays on the song', () => {
	const size = { columns: 10, rows: 4 };
	const ring = newRing({ columns: 8, rows: 2 });
	assert.deepEqual(moveRing(ring, { columns: 1, rows: 0 }, size), { ...ring, column: 1 });
	assert.deepEqual(moveRing(ring, { columns: 1, rows: 1, whole: true }, size), { ...ring, column: 2, row: 2 });
	assert.equal(moveRing(ring, { columns: -1, rows: 0 }, size), ring);
	assert.equal(clampRing({ ...ring, column: 5 }, { columns: 3, rows: 1 }).column, 0);
});

test('a color takes the entry of the nearest hue, a grey one white', () => {
	const table = [{ hex: '#ff0000', full: 5, dim: 7 }, { hex: '#0000ff', full: 45, dim: 47 }];
	const white = { full: 3, dim: 1 };
	assert.equal(paletteIndex({ hex: '#ff0040' }, table, white), 5);
	assert.equal(paletteIndex({ hex: '#3040ff', dim: true }, table, white), 47);
	assert.equal(paletteIndex({ hex: '#888888' }, table, white), 3);
	assert.equal(paletteIndex(undefined, table, white), 0);
});

test('the DAW port of a Launchkey and the User port of a Push are found by name', () => {
	const windows = findSurfaces({
		inputs: ['LKMK3 MIDI', 'MIDIIN2 (LKMK3 MIDI)', 'Ableton Push 3 MIDI', 'MIDIIN2 (Ableton Push 3 MIDI)', 'MIDIIN3 (Ableton Push 3 MIDI)', 'loopMIDI Port'],
		outputs: ['LKMK3 MIDI', 'MIDIOUT2 (LKMK3 MIDI)', 'Ableton Push 3 MIDI', 'MIDIOUT2 (Ableton Push 3 MIDI)', 'MIDIOUT3 (Ableton Push 3 MIDI)'],
	});
	assert.deepEqual(windows.map((f) => [f.profile.name, f.input, f.output]), [
		['Launchkey MK3', 'MIDIIN2 (LKMK3 MIDI)', 'MIDIOUT2 (LKMK3 MIDI)'],
		['Push 3', 'MIDIIN2 (Ableton Push 3 MIDI)', 'MIDIOUT2 (Ableton Push 3 MIDI)'],
	]);
	const mac = ['Launchkey MK3 88 LKMK3 MIDI Out', 'Launchkey MK3 88 LKMK3 DAW Out', 'Ableton Push 2 Live Port', 'Ableton Push 2 User Port'];
	assert.deepEqual(findSurfaces({ inputs: mac, outputs: mac }).map((f) => f.input), [mac[1], mac[3]]);
	assert.deepEqual(findSurfaces({ inputs: ['MIDIIN2 (Launchkey Mini MK3 MIDI)'], outputs: ['MIDIOUT2 (Launchkey Mini MK3 MIDI)'] }), []);
});

test('Launchkey: the pads show the first two scenes, and light by what plays', () => {
	const device = new SimulatedLaunchkey();
	const { host, controller } = connect(device);
	assert.equal(device.taken, true);
	const [top, bottom] = device.pads();
	assert.equal(top![0], 5, 'the clip that plays is at full light on the beat');
	assert.equal(top![1], 0, 'an empty cell is dark');
	assert.notEqual(bottom![1], 0);
	host.cycle = 0.15;
	controller.refresh();
	assert.equal(device.pads()[0]![0], 7, 'and dimmer in the second half of the beat');
	assert.equal(device.pads()[1]![0], 5, 'a clip that does not play holds its light');
	assert.deepEqual(device.screen, ['Parts 1-8', 'INTRO / DROP']);
});

test('Launchkey: a pad launches its cell, a second press or an empty pad stops the part', () => {
	const device = new SimulatedLaunchkey();
	const { host, hand } = connect(device);
	hand(device.press(2, 1));
	assert.deepEqual(host.taken(), ['part 2 {"section":1} row 1']);
	host.launches = [{ chain: 'part3', section: 1, at: 0 }];
	host.rows.set(2, 1);
	hand(device.press(2, 1));
	assert.deepEqual(host.taken(), ['part 2 "stop" row 1']);
	hand(device.press(1, 0));
	assert.deepEqual(host.taken(), ['part 1 "stop" row 0']);
});

test('Launchkey: the ring moves with the buttons and takes the pads and scenes with it', () => {
	const device = new SimulatedLaunchkey();
	const { host, controller, hand } = connect(device);
	hand(device.button(107));
	hand(device.button(103));
	assert.deepEqual([controller.ring.column, controller.ring.row], [1, 1]);
	assert.deepEqual(host.taken(), ['ring', 'ring']);
	hand(device.press(0, 0));
	hand(device.button(104, 1));
	assert.deepEqual(host.taken(), ['part 1 {"section":1} row 1', 'scene 1']);
	hand(device.hold(108, true, 1));
	hand(device.button(107));
	hand(device.hold(108, false, 1));
	assert.equal(controller.ring.row, 2);
	hand(device.button(104, 16));
	assert.deepEqual(host.taken(), ['ring'], 'Scene Up also comes as 104 on channel 16, which is no scene');
});

test('Launchkey: a fader picks its level up, then moves it', () => {
	const device = new SimulatedLaunchkey();
	const { host, hand } = connect(device);
	hand(device.level(0, 10));
	assert.deepEqual(host.taken(), ['waiting 0']);
	hand(device.level(0, 70));
	hand(device.level(0, 127));
	assert.deepEqual(host.taken(), ['level 0 0.551', 'level 0 1']);
	host.levels[1] = { kind: 'none', reason: 'why' };
	hand(device.level(1, 64));
	assert.deepEqual(host.taken(), ['say part2: why']);
});

test('Launchkey: transport, stop buttons and stop all with Shift', () => {
	const device = new SimulatedLaunchkey();
	const { host, hand } = connect(device);
	hand([...device.button(115), ...device.button(116), ...device.button(40), ...device.button(45)]);
	assert.deepEqual(host.taken(), ['play', 'stop', 'part 3 "stop" row 0']);
	hand([...device.hold(108, true, 1), ...device.button(45)]);
	assert.equal(host.taken().length, 9, 'every part that plays; part 2 rests');
	host.open = false;
	hand(device.press(0, 0));
	assert.deepEqual(host.taken(), ['say open a song first']);
});

test('Launchkey: the pots are left to the song, and nothing else is', () => {
	const device = new SimulatedLaunchkey();
	const { host, controller } = connect(device);
	const left = (messages: number[][]) => messages.filter((m) => !controller.receive(m));
	const pots = Array.from({ length: 8 }, (_, i) => [0xbf, 21 + i, 64]);
	assert.deepEqual(left(pots), pots);
	assert.deepEqual(host.taken(), []);
	const aftertouch = [0xa0, 96, 40];
	assert.deepEqual(left([...device.press(0, 0), aftertouch, ...device.level(0, 64), ...device.button(37), [0xb0, 21, 64], [0xbf, 20, 64], [0xbf, 29, 64]]), []);
});

test('the device is given back dark', () => {
	const device = new SimulatedLaunchkey();
	const { controller } = connect(device);
	const sent = controller.farewell();
	assert.deepEqual(sent.at(-1), [0x9f, 12, 0]);
	sent.slice(0, -1).forEach((m) => device.receive(m));
	assert.ok(device.pads().flat().every((light) => light === 0));
});

test('nothing is sent when nothing changed', () => {
	const device = new SimulatedLaunchkey();
	let messages = 0;
	const controller = new SurfaceController(LAUNCHKEY_MK3, (sent) => void (messages += sent.length, sent.forEach((m) => device.receive(m))), new FakeSong(), () => 0);
	controller.start();
	messages = 0;
	controller.refresh();
	assert.equal(messages, 0);
	controller.receive([0xbf, 3, 2]);
	assert.ok(messages > 16, 'back in Session mode the pads are lit again');
});

test('Push: 8 by 8 pads from the top left, pages, stop buttons and encoders', () => {
	const device = new SimulatedPush();
	const { host, controller, hand } = connect(device, push('Push 3'));
	assert.equal(device.taken, true);
	assert.equal(device.pads()[3]![0], 1);
	assert.deepEqual(device.pads()[4], [0, 0, 0, 0, 0, 0, 0, 0], 'under the last scene the pads are dark');
	hand(device.press(0, 3));
	hand(device.button(43));
	hand(device.button(22));
	hand(device.button(85));
	assert.deepEqual(host.taken(), ['part 0 {"section":3} row 3', 'scene 0', 'part 2 "stop" row 0', 'stop']);
	hand(device.button(63));
	assert.equal(controller.ring.column, 2);
	host.taken();
	hand(device.level(0, 21));
	hand(device.level(0, -21));
	assert.deepEqual(host.taken(), ['level 2 0.6', 'level 2 0.5']);
	hand([[0x90, 3, 127]]);
	assert.deepEqual(host.taken(), [], 'a finger on an encoder is no pad');
	assert.deepEqual(controller.farewell().at(-1)?.slice(-2), [0, 0xf7]);
});

test('an encoder adds up turns smaller than a step of the slider', () => {
	const levels = new LevelControls();
	const level: Level = { kind: 'slider', value: 1, min: 0, max: 4, step: 1 };
	const moves = Array.from({ length: 60 }, () => levels.encoder(0, 1 / 210, 'a', level)).filter(Boolean);
	assert.deepEqual(moves[0], { write: 2 });
});

test('a part without a slider is at its number, and its fader has the range of the slider it would get', () => {
	const code = "$kick: s('bd').gain(.8)\n$hat: s('hh')\n$bass: s('saw').gain(slider(0.3, 0, 2))\n$pad: s('sine').gain(\"<1 .5>\")\n";
	const levels = songLevels(code);
	assert.deepEqual([0, 1, 2, 3].map((c) => levels.of(c)?.level), [
		{ kind: 'fixed', value: 0.8 },
		{ kind: 'fixed', value: 1 },
		{ kind: 'slider', value: 0.3, min: 0, max: 2 },
		{ kind: 'fixed', value: 1 },
	]);
	const bass = levels.of(2)!;
	assert.equal(levels.sliderAt(bass.slider!.from), bass.slider!.index);
	const live = levels.of(2, () => 1.5)!.level;
	assert.equal(live.kind === 'slider' && live.value, 1.5);
	assert.equal(songLevels('$a: s(').of(0), undefined);
});

test('surfaces connect as they are plugged in, wait for a port that is held, and go', async () => {
	const midi = new SimulatedMidi();
	const host = new FakeSong();
	const log: string[] = [];
	const surfaces = new Surfaces({ midi, host, log: (m) => log.push(m) });
	const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
	const launchkey = new SimulatedLaunchkey();
	const device = new SimulatedPush();
	try {
		midi.held.add(device.input);
		midi.plug(launchkey);
		midi.plug(device);
		await settled();
		assert.deepEqual(surfaces.names, ['Launchkey MK3']);
		assert.ok(host.calls.includes('say Push 3 is held by another program'));
		midi.held.clear();
		midi.plug(new SimulatedLaunchkey());
		await settled();
		assert.deepEqual(surfaces.rings().map((r) => [r.name, r.columns, r.rows, r.color]), [['Launchkey MK3', 8, 2, 0], ['Push 3', 8, 8, 1]]);
		midi.unplug(device);
		assert.deepEqual(surfaces.names, ['Launchkey MK3']);
	} finally {
		surfaces.dispose();
	}
	assert.equal(launchkey.taken, false);
	assert.deepEqual(surfaces.rings(), []);
});
