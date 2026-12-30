// The control surfaces in a browser: the Session grid of the extension with a song that makes no sound, played by a
// Launchkey MK3 or a Push over WebMIDI, or by a simulated one on the page. `pnpm surface:page` serves it.
import '../../src/shared/tokens.css';
import { ArrangementPanel } from '../../src/arrangement/panel.ts';
import type { FromArrangement } from '../../src/shared/arrangement.ts';
import { LAUNCHKEY_PALETTE } from '../../src/shared/controlSurface/launchkey.ts';
import type { PaletteEntry } from '../../src/shared/controlSurface/palette.ts';
import { PUSH_PALETTE } from '../../src/shared/controlSurface/push.ts';
import { SimulatedLaunchkey, SimulatedMidi, SimulatedPush, type SimulatedSurface } from '../../src/shared/controlSurface/simulator.ts';
import { Surfaces } from '../../src/shared/controlSurface/surfaces.ts';
import { WebSurfaceMidi } from '../../src/shared/controlSurface/webMidi.ts';
import { el } from '../../src/ui/dom.ts';
import { LANES, PageSong, SECTIONS, TRACKS } from './song.ts';

const root = document.getElementById('app')!;
const bar = root.appendChild(el('div', 'bar'));
const devices = root.appendChild(el('div', 'devices'));
const levels = root.appendChild(el('div', 'levels'));
const session = root.appendChild(el('div', 'session'));
const lines = root.appendChild(el('pre', 'log'));

const log = (text: string) => {
	lines.textContent = `${new Date().toLocaleTimeString()}  ${text}\n${lines.textContent}`.slice(0, 4000);
};

const song = new PageSong(() => draw(), log, () => showRings());
const active: Surfaces[] = [];
let kept: unknown;
const panel = new ArrangementPanel({ root: session, post: (message) => click(message), state: { get: () => kept, set: (value) => (kept = value) }, mode: 'session' });
panel.handle({ type: 'model', song: 'page.strudel', tracks: TRACKS, sections: SECTIONS, lanes: LANES, sampled: true });

function click(message: FromArrangement): void {
	if (message.type === 'launch') song.launchScene(message.section);
	if (message.type !== 'launchClip') return;
	const { section, clip, row = 0 } = message;
	song.launchPart(message.chain, clip !== undefined ? { clip } : section !== undefined ? { section } : 'stop', row);
}

function showRings(): void {
	panel.handle({ type: 'rings', rings: active.flatMap((surfaces) => surfaces.rings()).map((ring, color) => ({ ...ring, color })) });
}

const meters = TRACKS.map((track) => {
	const box = levels.appendChild(el('label', 'level', track.name));
	const meter = box.appendChild(document.createElement('meter'));
	return meter;
});

function draw(): void {
	panel.handle({ type: 'playing', on: song.playing });
	if (song.playing) panel.handle({ type: 'clock', ...song.clock() });
	for (let i = 0; i < SECTIONS.length; i++) panel.handle({ type: 'jump', state: song.queued?.section === i ? 'queued' : 'landed', section: i, at: song.queued?.at ?? 0, to: 0 });
	panel.handle({ type: 'clipLaunches', launches: song.launches, rows: [...song.rows] });
	meters.forEach((meter, i) => {
		const level = song.level(i);
		meter.value = level.kind === 'none' ? 0 : level.value;
	});
}
setInterval(() => song.playing && panel.handle({ type: 'clock', ...song.clock() }), 100);

function button(text: string, run: () => void): void {
	bar.appendChild(el('button', '', text)).addEventListener('click', run);
}

/** Asks the browser for MIDI. SysEx puts a Push into User mode and writes the Launchkey's screen; without it the pads of a Launchkey still work. */
async function connect(): Promise<string[]> {
	if (!navigator.requestMIDIAccess) {
		log('this browser has no WebMIDI: use Chrome or Edge');
		return [];
	}
	const access = await navigator.requestMIDIAccess({ sysex: true }).catch(() => navigator.requestMIDIAccess());
	const midi = new WebSurfaceMidi(access);
	const { inputs, outputs } = midi.names();
	log(`MIDI allowed${access.sysexEnabled ? ', with SysEx' : ', without SysEx: a Push stays in Live mode'}. In: ${inputs.join(', ')}. Out: ${outputs.join(', ')}`);
	active.push(new Surfaces({ midi, host: song, log }));
	return inputs;
}

/** The color of a light of a simulated device. */
function lightColor(index: number, palette: PaletteEntry[]): string {
	const entry = palette.find((e) => e.full === index || e.dim === index);
	if (entry) return entry.full === index ? entry.hex : `color-mix(in srgb, ${entry.hex} 35%, black)`;
	return index ? '#ddd' : '#222';
}

function simulate(device: SimulatedSurface, palette: PaletteEntry[], faders: boolean): void {
	const midi = new SimulatedMidi();
	active.push(new Surfaces({ midi, host: song, log }));
	midi.plug(device);
	const box = devices.appendChild(el('div', 'device'));
	const screen = box.appendChild(el('pre', 'screen'));
	const grid = box.appendChild(el('div', 'pads'));
	const pads = device.pads().map((row, r) => row.map((_, c) => {
		const pad = grid.appendChild(el('button', 'pad'));
		pad.addEventListener('click', () => midi.hand(device, device.press(c, r)));
		return pad;
	}));
	const row = box.appendChild(el('div', 'faders'));
	for (let i = 0; i < 8; i++) row.appendChild(fader(i, faders, (value) => midi.hand(device, device.level(i, value))));
	const arrows: [string, number][] = faders ? [['up', 106], ['down', 107], ['left', 102], ['right', 103]] : [['up', 46], ['down', 47], ['left', 44], ['right', 45]];
	for (const [name, controller] of arrows) box.appendChild(el('button', '', name)).addEventListener('click', () => midi.hand(device, device.button(controller)));
	setInterval(() => {
		screen.textContent = device.screen.join('\n');
		device.pads().forEach((lights, r) => lights.forEach((light, c) => (pads[r]![c]!.style.background = lightColor(light, palette))));
	}, 50);
}

/** A fader has a position; an encoder sends how far it turned. */
function fader(index: number, absolute: boolean, send: (value: number) => void): HTMLElement {
	const input = document.createElement('input');
	input.type = 'range';
	input.max = '127';
	input.title = `${absolute ? 'Fader' : 'Encoder'} ${index + 1}`;
	let last = Number(input.value);
	input.addEventListener('input', () => {
		const value = Number(input.value);
		send(absolute ? value : value - last);
		last = value;
	});
	return input;
}

button('Connect MIDI', () => void connect().catch((error: unknown) => log(`MIDI refused: ${String(error)}`)));
button('Simulated Launchkey', () => simulate(new SimulatedLaunchkey(), LAUNCHKEY_PALETTE, true));
button('Simulated Push', () => simulate(new SimulatedPush(), PUSH_PALETTE, false));
button('Play', () => song.transport('play'));
button('Stop', () => song.transport('stop'));
log('Connect MIDI asks the browser for the controllers; it opens a Launchkey MK3 or a Push it finds. There is no sound here.');
draw();
// To read and drive the page from outside (DevTools).
Object.assign(window, { surfacePage: { connect, song, active, simulated: { SimulatedLaunchkey, SimulatedPush } } });
