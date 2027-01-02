import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RackView } from '../devices.ts';
import { readDrumPart } from '../rack/drums.ts';
import { readRack } from '../rack/read.ts';
import { SurfaceController, type SurfaceHost, type SurfaceRack } from './controller.ts';
import { ControlTurns, type DeviceControl, DevicePicker, type DeviceView, DRUM_RACK } from './deviceControls.ts';
import { drumPadAt, surfacePads, type SurfacePads } from './drumPads.ts';
import { LAUNCHKEY_MK3 } from './launchkey.ts';
import type { SurfaceProfile } from './model.ts';
import { push } from './push.ts';
import { SimulatedLaunchkey, SimulatedPush, type SimulatedSurface } from './simulator.ts';
import { ViewFront } from './viewFront.ts';

/** The Rack of the first part of `code` as the Devices view gets it. */
function rackOf(code: string): RackView {
	const rack = readRack(code, 0)!;
	const drums = readDrumPart(code, rack);
	return { ...rack, song: 'song', playing: true, ...(drums ? { drums } : {}) };
}

const BASS = rackOf("$bass: note('c2').s('sawtooth').lpf(slider(800, 200, 4000)).lpq(5).gain(\"<.5 1>\").room(.3)\n");
const DRUMS = rackOf("$drums: s('bd sd').bank('RolandTR909').gain(.8)\n");
const titles = (view: DeviceView) => view.devices.map((d) => d.title);

/** The Rack of a part as a surface sees it, in front, with the calls made on it. */
class FakeRack implements SurfaceRack {
	calls: string[] = [];
	front: SurfaceRack['front'] = 'devices';
	playPads = false;
	mapped = new Set<number>();
	readonly picker = new DevicePicker();
	private readonly live = new Map<string, number>();
	readonly rack: RackView;
	constructor(rack: RackView) {
		this.rack = rack;
	}
	view = () => this.picker.view(this.rack, (card, param) => this.live.get(`${card}/${param.name}`));
	devices = () => (this.front === 'devices' ? this.view() : undefined);
	show = (view: SurfaceRack['front']) => void (this.front = view);
	pick = (id: string) => this.picker.pick(this.view().key, id);
	page = (by: 1 | -1) => void this.picker.turn(this.view(), by);
	setControl = (control: DeviceControl, value: number) => {
		this.live.set(`${control.card}/${control.param}`, value);
		this.calls.push(`${control.param} ${Math.round(value * 1000) / 1000}`);
	};
	songHas = ([, controller = 0]: readonly number[]) => this.mapped.has(controller);
	pads = (): SurfacePads | undefined => (this.playPads && this.rack.drums ? surfacePads('drums', this.rack.drums, '#ff0000') : undefined);
	hit = (sound: string) => void this.calls.push(`hit ${sound}`);
	taken = () => this.calls.splice(0);
}

function connect(device: SimulatedSurface, profile: SurfaceProfile, rack: FakeRack) {
	const levels: string[] = [];
	const host: SurfaceHost = {
		rack,
		session: () => ({ key: 'song', playing: true, position: 0, parts: [{ name: 'bass', muted: false }], rows: [{ label: 'A', section: 0 }], cells: [[]], scene: 0, launches: new Map(), launchRows: new Map() }),
		launchScene: () => {},
		launchPart: () => {},
		transport: () => {},
		level: () => ({ kind: 'slider', value: 0.5, min: 0, max: 1 }),
		setLevel: (column, value) => void levels.push(`level ${column} ${value}`),
		waiting: () => {},
		say: (text) => void rack.calls.push(`say ${text}`),
		ringMoved: () => {},
	};
	let now = 0;
	const controller = new SurfaceController(profile, (messages) => messages.forEach((m) => device.receive(m)), host, () => now);
	controller.start();
	return { controller, levels, hand: (messages: number[][]) => messages.map((m) => controller.receive(m)), wait: (seconds: number) => void ((now += seconds), controller.refresh()) };
}

test('the encoders follow the view shown last, and stay when neither is in sight', () => {
	const front = new ViewFront();
	assert.equal(front.now, 'faders');
	front.sight('devices', true);
	assert.equal(front.now, 'devices');
	front.sight('devices', false);
	assert.equal(front.now, 'devices');
	front.sight('faders', true);
	front.sight('devices', true);
	front.touched('faders');
	assert.equal(front.now, 'faders');
	front.sight('faders', false);
	assert.equal(front.now, 'devices');
});

test('a part has a row of devices, and the first with a control is picked', () => {
	const picker = new DevicePicker();
	const bass = picker.view(BASS);
	assert.ok(titles(bass).some((title) => /low-pass/i.test(title)), titles(bass).join(', '));
	assert.ok(bass.controls.length > 0);
	const drums = picker.view(DRUMS);
	assert.equal(drums.devices[0]?.id, DRUM_RACK);
	assert.ok(!drums.devices.some((d) => DRUMS.drums!.claims.includes(d.id)), 'its sound and bank are the Drum Rack');
	assert.notEqual(drums.picked, 0);
});

test('pages go through the controls of a device and on to the next one, and back', () => {
	const picker = new DevicePicker();
	const seen = [picker.view(BASS)];
	while (picker.turn(seen.at(-1)!, 1)) seen.push(picker.view(BASS));
	const last = seen.at(-1)!;
	assert.equal(last.picked, last.devices.length - 1);
	for (const view of seen) assert.ok(view.controls.length <= 8);
	const back = [last];
	while (picker.turn(back.at(-1)!, -1)) back.push(picker.view(BASS));
	assert.equal(back.at(-1)!.picked, 0);
});

const control = (value: number, range: DeviceControl['range']): DeviceControl => ({ card: 'c', param: 'p', label: 'P', value, range, text: '' });

test('an encoder turns a frequency evenly and adds up turns smaller than a step', () => {
	const turns = new ControlTurns();
	const cutoff = control(200, { min: 20, max: 20000, log: true });
	const half = turns.encoder(0, 1 / 3, 'a', cutoff);
	assert.ok(half && 'write' in half && Math.abs(half.write - 2000) < 1, 'a third of the turn is ten times the frequency');
	const steps = control(1, { min: 0, max: 4, step: 1 });
	const moves = Array.from({ length: 60 }, () => turns.encoder(1, 1 / 210, 'b', steps)).filter(Boolean);
	assert.deepEqual(moves[0], { write: 2 });
	assert.equal(turns.encoder(2, 0.5, 'c', { ...steps, fixed: 'why' }), undefined);
});

test('a pot takes a control over once it reaches it, and again after another control had it', () => {
	const turns = new ControlTurns();
	const at = (value: number) => control(value, { min: 0, max: 10 });
	assert.deepEqual(turns.pot(0, 0.1, 'a', at(5)), { waiting: 0.1 });
	assert.deepEqual(turns.pot(0, 0.6, 'a', at(5)), { write: 6 });
	assert.deepEqual(turns.pot(0, 0.7, 'a', at(6)), { write: 7 });
	assert.deepEqual(turns.pot(0, 0.75, 'b', at(1)), { waiting: 0.75 });
});

test('Push: the encoders are the controls of the device in front, and the levels in the Faders', () => {
	const device = new SimulatedPush();
	const rack = new FakeRack(BASS);
	const { hand, levels } = connect(device, push('Push 3'), rack);
	const filter = rack.view().devices.findIndex((d) => /low-pass/i.test(d.title));
	hand(device.button(102 + filter));
	assert.equal(rack.view().picked, filter);
	hand(device.level(0, 21));
	assert.match(rack.taken()[0]!, /^(lpf|cutoff) \d/);
	assert.deepEqual(levels, []);
	hand(device.button(112));
	assert.equal(rack.front, 'faders');
	hand(device.level(0, 21));
	assert.deepEqual(levels, ['level 0 0.6']);
	hand(device.button(110));
	assert.equal(rack.front, 'devices');
});

test('Push: a control a pattern moves says so and does not turn', () => {
	const device = new SimulatedPush();
	const rack = new FakeRack(BASS);
	const { hand } = connect(device, push('Push 3'), rack);
	const card = BASS.cards.find((c) => c.params.some((p) => p.kind === 'modulated'))!;
	rack.pick(card.id);
	const index = rack.view().controls.findIndex((c) => c.fixed);
	hand(device.level(index, 21));
	assert.match(rack.taken()[0]!, /^say .*: it follows/);
});

test('Launchkey: the pots turn the device in front, but for the ones the song has', () => {
	const device = new SimulatedLaunchkey();
	const rack = new FakeRack(BASS);
	const { hand } = connect(device, LAUNCHKEY_MK3, rack);
	rack.pick(BASS.cards.find((c) => c.kind === 'lpf')!.id);
	const pot = (index: number, value: number) => hand([[0xbf, 21 + index, value]]);
	assert.deepEqual([...pot(0, 0), ...pot(0, 127)], [true, true]);
	assert.deepEqual(rack.taken(), ['lpf 4000']);
	rack.mapped.add(21);
	assert.deepEqual(pot(0, 64), [false]);
	rack.mapped.clear();
	rack.front = 'faders';
	assert.deepEqual(pot(0, 64), [false]);
	assert.deepEqual(rack.taken(), []);
});

test('the first pads are the Drum Rack from the bottom left', () => {
	const big = { columns: 8, rows: 8 };
	assert.deepEqual([[0, 7], [3, 7], [0, 6], [3, 4], [4, 7], [0, 3]].map(([c, r]) => drumPadAt(c!, r!, big)), [0, 3, 4, 15, undefined, undefined]);
	const small = { columns: 8, rows: 2 };
	assert.deepEqual([[0, 1], [3, 0], [4, 1], [7, 0]].map(([c, r]) => drumPadAt(c!, r!, small)), [0, 7, 8, 15]);
});

test('Push: the pads play the Drum Rack while it has them, and the Session after', () => {
	const device = new SimulatedPush();
	const rack = new FakeRack(DRUMS);
	const { hand, wait } = connect(device, push('Push 3'), rack);
	rack.playPads = true;
	wait(1);
	const lit = device.pads();
	assert.notEqual(lit[7]![0], 0);
	assert.ok(lit.slice(0, 4).flat().every((light) => light === 0), 'the pads above are dark');
	hand(device.press(1, 7));
	assert.deepEqual(rack.taken(), [`hit ${rack.pads()!.pads[1]!.sound}`]);
	assert.equal(device.pads()[7]![1], 122, 'white while it sounds');
	wait(1);
	assert.notEqual(device.pads()[7]![1], 122);
	hand(device.press(7, 0));
	assert.deepEqual(rack.taken(), [], 'no clip is launched');
	rack.playPads = false;
	wait(0);
	assert.equal(device.pads()[7]![0], 0);
});
