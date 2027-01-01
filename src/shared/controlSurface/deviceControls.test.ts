import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RackView } from '../devices.ts';
import { readDrumPart } from '../rack/drums.ts';
import { readRack } from '../rack/read.ts';
import { SurfaceController, type SurfaceHost, type SurfaceRack } from './controller.ts';
import { ControlTurns, type DeviceControl, DevicePicker, type DeviceView, DRUM_RACK } from './deviceControls.ts';
import { padChange, rowChanges } from './drumRows.ts';
import { drumPadAt, surfacePads, type SurfacePads } from './drumPads.ts';
import { LAUNCHKEY_MK3 } from './launchkey.ts';
import type { SurfaceProfile } from './model.ts';
import { push } from './push.ts';
import { screenFrame } from './screen/draw.ts';
import { devicePage } from './screen/view.ts';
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

test('the card of the sound is named as in the Rack', () => {
	assert.ok(titles(new DevicePicker().view(BASS, () => undefined)).includes('Oscillator'));
	assert.ok(titles(new DevicePicker().view(rackOf("$keys: s('piano*2').lpf(800)\n"), () => undefined)).includes('Sound'));
});

/** The Rack of a part as a surface sees it, in front, with the calls made on it. */
class FakeRack implements SurfaceRack {
	calls: string[] = [];
	fingers: string[] = [];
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
	open = (on: boolean) => (on ? this.picker.open(this.view()) : this.picker.close());
	bypass = (id: string) => void this.calls.push(`bypass ${id}`);
	remove = (id: string) => void this.calls.push(`remove ${id}`);
	bank = (page: number) => this.picker.pick(this.view().key, this.view().devices[this.view().picked]!.id, page);
	page = (by: 1 | -1) => void this.picker.turn(this.view(), by);
	setControl = (control: DeviceControl, value: number) => {
		this.live.set(`${control.card}/${control.param}`, value);
		this.calls.push(`${control.param} ${Math.round(value * 1000) / 1000}`);
	};
	songHas = ([, controller = 0]: readonly number[]) => this.mapped.has(controller);
	pads = (): SurfacePads | undefined => (this.playPads && this.rack.drums ? surfacePads('drums', this.rack.drums, '#ff0000') : undefined);
	hit = (sound: string) => void this.calls.push(`hit ${sound}`);
	pickPad = (sound: string) => this.picker.pickPad(this.view(), sound);
	changePad = (sound: string, what: 'row' | 'mute' | 'solo') => void this.calls.push(`${what} ${sound}`);
	taken = () => this.calls.splice(0);
}

function connect(device: SimulatedSurface, profile: SurfaceProfile, rack: FakeRack) {
	const levels: string[] = [];
	const selected: number[] = [];
	const host: SurfaceHost = {
		rack,
		selectPart: (column) => void selected.push(column),
		selectedPart: () => selected.at(-1),
		finger: (index, on) => void rack.fingers.push(`${index} ${on ? 'on' : 'off'}`),
		session: () => ({ key: 'song', playing: true, position: 0, parts: [{ name: 'bass', muted: false }], rows: [{ label: 'A', section: 0 }], cells: [[]], scene: 0, launches: new Map(), launchRows: new Map() }),
		launchScene: () => {},
		launchPart: (column, press) => void rack.calls.push(`part ${column} ${JSON.stringify(press)}`),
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
	return { controller, levels, selected, hand: (messages: number[][]) => messages.map((m) => controller.receive(m)), wait: (seconds: number) => void ((now += seconds), controller.refresh()) };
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

const control = (value: number, range: DeviceControl['range']): DeviceControl => ({ card: 'c', param: 'p', label: 'P', value, def: 0, range, text: '' });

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
	assert.equal(device.pads()[7]![1], 11, 'green while it sounds');
	wait(1);
	assert.notEqual(device.pads()[7]![1], 11);
	hand(device.press(7, 0));
	assert.deepEqual(rack.taken(), [], 'no clip is launched');
	rack.playPads = false;
	wait(0);
	assert.equal(device.pads()[7]![0], 0);
});

/** A device with more controls than encoders. */
const WIDE: RackView = {
	...BASS,
	cards: BASS.cards.map((card) => (card.kind === 'lpf' ? { ...card, params: Array.from({ length: 11 }, (_, i) => ({ ...card.params[0]!, name: `p${i}`, label: `P${i}` })) } : card)),
};
const [MUTE, DELETE, STOP, SHIFT] = [60, 118, 29, 49];
const FILTER = BASS.cards.find((card) => card.kind === 'lpf')!;

function onPush(rack: FakeRack) {
	const device = new SimulatedPush();
	const song = connect(device, push('Push 3'), rack);
	const at = (id: string) => 102 + rack.view().devices.findIndex((d) => d.id === id);
	const held = (key: number, messages: number[][]) => song.hand([...device.hold(key, true), ...messages, ...device.hold(key, false)]);
	return { ...song, device, at, held };
}

test('Push: a second press opens a device, its pages are under the screen, and the first button goes back', () => {
	const rack = new FakeRack(WIDE);
	const { device, hand, at, selected } = onPush(rack);
	rack.pick(BASS.cards.find((card) => card.kind !== 'lpf')!.id);
	hand(device.button(at(FILTER.id)));
	assert.equal(rack.view().open, false);
	hand(device.button(at(FILTER.id)));
	assert.deepEqual([rack.view().open, rack.view().banks], [true, ['P0', 'P8']]);
	hand(device.button(21));
	assert.deepEqual([rack.view().page, rack.view().controls.map((c) => c.label)], [1, ['P8', 'P9', 'P10']]);
	hand(device.button(63));
	assert.deepEqual([rack.view().page, rack.view().open], [1, true], 'Page does not leave an open device');
	hand(device.button(25));
	hand(device.button(103));
	assert.equal(rack.view().page, 1, 'the other buttons do nothing');
	assert.deepEqual(selected, []);
	hand(device.button(102));
	assert.deepEqual([rack.view().open, rack.view().devices[rack.view().picked]?.id], [false, FILTER.id]);
});

test('Push: the wheel goes from device to device, its press opens one and left goes back', () => {
	const rack = new FakeRack(WIDE);
	const { device, hand } = onPush(rack);
	const [turn, press, left] = [[[0xb0, 70, 1]], device.button(94), device.button(93)];
	rack.pick(rack.view().devices[0]!.id);
	hand(turn);
	assert.equal(rack.view().picked, 1);
	hand([...press, ...left]);
	assert.equal(rack.view().open, false);
	hand([...press, [0xb0, 70, 127]]);
	assert.deepEqual([rack.view().open, rack.view().picked], [true, 1], 'an open device turns its pages');
});

/** A drum part whose machine has more pads than buttons under the display. */
const KIT = ['bd', 'sd', 'rim', 'cp', 'lt', 'mt', 'ht', 'hh', 'oh', 'cr'];
const MACHINE: RackView = { ...DRUMS, drums: { ...DRUMS.drums!, drumRack: { ...DRUMS.drums!.drumRack, kit: KIT } } };

test('Push: an open Drum Rack has its pads under the screen and the row of one on the encoders', () => {
	const rack = new FakeRack(MACHINE);
	const { device, hand, held } = onPush(rack);
	hand([...device.button(102), ...device.button(102)]);
	assert.deepEqual([rack.view().open, rack.view().pages], [true, 2]);
	assert.deepEqual(rack.view().controls.map((c) => c.label), ['Length', 'Rate', 'Direction', 'Swing', 'Hits', 'Over', 'Rotate']);
	assert.deepEqual(rack.view().controls.slice(0, 5).map((c) => c.text), ['16', '16', 'Forward', 'Off', '1']);
	hand(device.button(21));
	assert.equal(rack.view().drum!.pads[rack.view().drum!.picked]!.sound, 'sd');
	hand(device.level(0, 21));
	assert.match(rack.taken()[0]!, /^length \d+$/);
	hand(device.button(22));
	assert.deepEqual([rack.view().controls.length, rack.taken()], [0, []], 'rim has no row');
	hand(device.button(22));
	held(DELETE, device.button(20));
	held(MUTE, [...device.button(21), ...device.button(22)]);
	assert.deepEqual(rack.taken(), ['row rim', 'row bd', 'mute sd', 'say rim does not play in this part']);
	hand(device.button(63));
	assert.deepEqual([rack.view().page, rack.view().drum!.picked], [1, 2], 'Page shows the other pads and keeps the picked one');
	rack.playPads = true;
	hand(device.press(1, 7));
	assert.deepEqual([rack.taken(), rack.view().drum!.picked, rack.view().page], [['hit sd'], 1, 0], 'the pad that was played is picked');
	hand(device.button(102));
	assert.deepEqual([rack.view().open, rack.view().picked], [false, 0]);
});

test('the turned controls of a row are changes of the Sequence', () => {
	const drums = MACHINE.drums!;
	const turned = (values: Record<string, number>) => rowChanges(drums, 'sd', new Map(Object.entries(values)));
	assert.deepEqual(turned({ length: 12, dir: 2, swing: 0.1 }), [{ row: 1, length: 12 }, { row: 1, dir: 'pingpong' }, { row: 1, swing: 0.1 }]);
	assert.deepEqual(turned({ k: 9, n: 8 }).map((change) => 'euclid' in change && [change.euclid.k, change.euclid.n]), [[8, 8]]);
	assert.deepEqual(turned({ dir: 0 }), [{ row: 1, dir: 'forward' }]);
	assert.deepEqual(rowChanges(drums, 'rim', new Map([['length', 3]])), []);
	assert.deepEqual([padChange(drums, 'sd', 'mute'), padChange(drums, 'rim', 'mute'), padChange(drums, 'rim', 'row')], [{ row: 1, muted: true }, undefined, { pad: 'rim' }]);
});

test('the screen of an open Drum Rack names the pads and says how to add one', () => {
	const rack = new FakeRack(MACHINE);
	const frame = { session: { parts: [{ name: 'drums', muted: false }] }, ring: { column: 0 }, selected: 0, fingers: new Set<number>() };
	rack.pick(DRUM_RACK);
	rack.open(true);
	rack.pickPad('rim');
	const page = devicePage(rack.view(), MACHINE, frame);
	assert.ok(page.kind === 'page');
	assert.deepEqual(page.lower.slice(0, 3).map((name) => name && [name.text, !!name.on, !!name.off]), [['bd', false, false], ['sd', false, false], ['rim', true, true]]);
	assert.match(page.hint ?? '', /^rim does not play/);
	assert.match(page.title ?? '', /: Drum Rack: rim$/);
	assert.equal(screenFrame(page).length, 160 * 2048);
});

test('Push: a button under the screen selects its part, with Stop Clip it stops it', () => {
	const rack = new FakeRack(BASS);
	const { device, hand, held, selected } = onPush(rack);
	hand([...device.button(20), ...device.button(21)]);
	assert.deepEqual([selected, rack.taken()], [[0], []], 'there is no second part');
	held(STOP, device.button(20));
	assert.deepEqual([selected, rack.taken()], [[0], ['part 0 "stop"']]);
	rack.front = 'faders';
	hand(device.button(20));
	assert.deepEqual(selected, [0, 0]);
});

test('Push: Mute and a device switches it, and a device that cannot says so', () => {
	const rack = new FakeRack(DRUMS);
	const { device, held } = onPush(rack);
	const card = rack.view().devices.findIndex((d) => d.switches);
	held(MUTE, device.button(102 + card));
	assert.deepEqual(rack.taken(), [`bypass ${rack.view().devices[card]!.id}`]);
	held(MUTE, device.button(102));
	assert.deepEqual(rack.taken(), ['say Drum Rack cannot be switched off']);
	held(DELETE, device.button(102 + card));
	held(DELETE, device.button(102));
	assert.deepEqual(rack.taken(), [`remove ${rack.view().devices[card]!.id}`, 'say Drum Rack cannot be taken out of the part'], 'Delete takes it out');
});

test('Push: Shift turns a tenth as far, on a control and on a level', () => {
	const rack = new FakeRack(BASS);
	const { device, hand, held, levels } = onPush(rack);
	rack.pick(FILTER.id);
	const value = () => rack.view().controls[0]!.value;
	const start = value();
	hand(device.level(0, 21));
	const coarse = Math.log(value() / start);
	const middle = value();
	held(SHIFT, device.level(0, 21));
	assert.ok(Math.abs(Math.log(value() / middle) / coarse - 0.1) < 0.01);
	rack.front = 'faders';
	held(SHIFT, device.level(0, 21));
	assert.deepEqual(levels, ['level 0 0.51']);
});

test('Push: a finger marks a control, and Delete with a touch sets it back', () => {
	const rack = new FakeRack(BASS);
	const { hand, held } = onPush(rack);
	rack.pick(FILTER.id);
	const { param, def } = rack.view().controls[0]!;
	hand([[0x90, 0, 127], [0x90, 0, 0], [0x90, 9, 127]]);
	assert.deepEqual([rack.fingers, rack.taken()], [['0 on', '0 off'], []]);
	held(DELETE, [[0x90, 0, 127], [0x90, 0, 0]]);
	assert.deepEqual(rack.taken(), [`${param} ${def}`]);
	held(DELETE, [[0x90, 0, 127], [0x90, 0, 0]]);
	assert.deepEqual(rack.taken(), [], 'it is there already');
	hand([[0x90, 0, 127]]);
	assert.deepEqual(rack.taken(), [], 'Delete was let go');
});

test('the screen names the parts under the devices, and the pages of an open one', () => {
	const rack = new FakeRack(WIDE);
	const frame = { session: { parts: [{ name: 'bass', muted: false }, { name: 'hats', muted: true }] }, ring: { column: 0 }, selected: 0, fingers: new Set([1]) };
	rack.pick(FILTER.id);
	const page = () => {
		const shown = devicePage(rack.view(), WIDE, frame);
		assert.ok(shown.kind === 'page');
		return shown;
	};
	assert.deepEqual(page().lower.slice(0, 3).map((name) => name && [name.text, !!name.on, !!name.off]), [['bass', true, false], ['hats', false, true], undefined]);
	assert.deepEqual(page().cells.slice(0, 3).map((cell) => !!cell?.held), [false, true, false]);
	assert.equal(page().title, undefined);
	rack.open(true);
	assert.deepEqual(page().lower.slice(0, 3).map((name) => name?.text), ['P0', 'P8', undefined]);
	assert.equal(page().names[0]?.text, '< Back');
	assert.match(page().title ?? '', /^bass: /);
	assert.equal(screenFrame(page()).length, 160 * 2048);
});

test('the frame goes to the part whose devices show, no further than it has to', () => {
	const rack = new FakeRack(BASS);
	const device = new SimulatedPush();
	const parts = Array.from({ length: 12 }, (_, i) => ({ name: `part${i}`, muted: false }));
	let chosen = 2;
	const host: SurfaceHost = {
		rack, selectPart: () => {}, selectedPart: () => chosen,
		session: () => ({ key: 'song', playing: false, parts, rows: [{ label: 'A', section: 0 }], cells: parts.map(() => []), scene: -1, launches: new Map(), launchRows: new Map() }),
		launchScene: () => {}, launchPart: () => {}, transport: () => {}, level: () => ({ kind: 'slider', value: 0.5, min: 0, max: 1 }), setLevel: () => {}, waiting: () => {}, say: () => {}, ringMoved: () => {},
	};
	const controller = new SurfaceController(push('Push 3'), (messages) => messages.forEach((m) => device.receive(m)), host, () => 0);
	controller.start();
	assert.equal(controller.ring.column, 0);
	chosen = 9;
	controller.refresh();
	assert.equal(controller.ring.column, 2);
	device.button(44).forEach((message) => controller.receive(message));
	controller.refresh();
	assert.equal(controller.ring.column, 1, 'the arrows still move it away from that part');
});

test('Push: the wheel and the arrows go from pad to pad of an open Drum Rack', () => {
	const rack = new FakeRack(MACHINE);
	const { device, hand } = onPush(rack);
	const picked = () => rack.view().drum!.picked;
	hand([...device.button(102), ...device.button(102), [0xb0, 70, 2]]);
	assert.equal(picked(), 2);
	hand(device.button(46));
	assert.equal(picked(), 6, 'up is the row of four above');
	hand([...device.button(47), ...device.button(44)]);
	assert.equal(picked(), 1);
	rack.taken();
	hand([[0xb0, 70, 1], ...device.button(94)]);
	assert.deepEqual(rack.taken(), ['row rim'], 'the press gives a pad without a row one');
});

test('a control with names turns through them, from the first one when the code says none', () => {
	const choice = (text?: string): RackView => ({ ...BASS, cards: [{ ...FILTER, params: [{ ...FILTER.params[0]!, kind: text ? 'text' : 'missing', ...(text ? { text } : { text: undefined }), options: ['12db', 'ladder', '24db'] }] } as (typeof BASS.cards)[number]] });
	const control = (rack: RackView) => new DevicePicker().view(rack).controls[0]!;
	assert.deepEqual([control(choice()).text, control(choice("'24db'")).value, control(choice('"<a b>"')).fixed], ['12db', 2, 'it follows <a b>']);
});

test('Push: Shift and the wheel move a pattern effect, and say why another stays', () => {
	const rack = new FakeRack(BASS);
	const { hand, held } = onPush(rack);
	hand([]);
	rack.pick(FILTER.id);
	held(SHIFT, [[0xb0, 70, 1]]);
	assert.match(rack.taken()[0] ?? '', /^say .*only pattern effects/);
});
