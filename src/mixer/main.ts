// The Mixer: one strip per chain, side by side as in the Session view of
// Live, with the sliders as faders and the sidechain as cables. The host sends the model
// it read from the code; this page draws it and keeps which strips are unfolded. See
// "Mixer panel" in doc/DAW-PLAN.md.
//
// A fader changes the sound at once and the number in the code after a moment. M, S, G,
// the scope boxes and the cables are edits the host carries out. Play, Stop and BPM are
// in Music Controls, at the top of the Library (src/browser/controls.ts).
import './mixer.css';
import type { MixerChain, MixerModel, MixerSlider, StackGroup, StackMember } from '../shared/chains.ts';
import { TRACK_PALETTE } from '../shared/colors.ts';
import type { ClockSnapshot } from '../shared/controls.ts';
import { DROP_MIME } from '../shared/drop.ts';
import type { MixerRouting, MixerViewMode, ToMixer } from '../shared/mixer.ts';
import type { MidiDevice } from '../shared/midiRoutes.ts';
import type { ScopeFrame } from '../shared/protocol.ts';
import { type CableSpec, CableLayer } from './cables.ts';
import { el } from '../ui/dom.ts';
import { place, post, showMenu, vscode } from './dom.ts';
import { MacroBar, openLfo } from './perform.ts';

interface Saved {
	/** Strips unfolded, by name. A name, not an index: a chain added above must not unfold another. */
	unfolded: string[];
	/** ALL, CHAINS or MIDI. */
	view?: MixerViewMode;
	/** Stack groups unfolded, by the part's name, and member strips unfolded, as `<part>/<member index>`. */
	groups?: string[];
}
const saved = (vscode.getState() as Saved | undefined) ?? { unfolded: [] };
const unfolded = new Set(saved.unfolded);
const openGroups = new Set(saved.groups ?? []);
/** The view starts on CHAINS, as the faders were before the MIDI strips, and is remembered. */
let view: MixerViewMode = saved.view ?? 'chains';
const keep = () => vscode.setState({ unfolded: [...unfolded], view, groups: [...openGroups] } satisfies Saved);

const app = document.getElementById('app')!;
app.insertAdjacentHTML('beforeend', jackSymbols());
const bar = app.appendChild(el('div', 'bar'));
// [ ALL | CHAINS | MIDI ]: the parts with the MIDI strips at their right, the parts alone, the MIDI routing alone.
const views = bar.appendChild(el('div', 'views'));
const viewButtons = (['all', 'chains', 'midi'] as const).map((mode) => {
	const button = views.appendChild(el('button', 'view', mode.toUpperCase()));
	button.title = mode === 'all' ? 'The parts, and their MIDI strips at the right' : mode === 'chains' ? 'The parts with their faders' : 'MIDI routing: which part plays which device';
	button.addEventListener('click', () => setView(mode));
	return button;
});
function setView(mode: MixerViewMode): void {
	view = mode;
	keep();
	draw();
}
const songName = bar.appendChild(el('span', 'song'));
const staleNote = bar.appendChild(el('span', 'stale', 'code does not parse, showing the last good state'));
bar.appendChild(el('span', 'spacer'));
const toolbar = bar.appendChild(el('div', 'toolbar'));
const tool = (text: string, title: string, onClick?: () => void) => {
	const button = toolbar.appendChild(el('button', 'tool', text));
	button.title = title;
	if (onClick) button.addEventListener('click', onClick);
	else button.disabled = true;
	return button;
};
const foldAll = (open: boolean) => {
	unfolded.clear();
	if (open && model) for (const name of [MASTER, ...model.chains.map((chain) => chain.name)]) unfolded.add(name);
	keep();
	draw();
};
// One button that does what is not done yet: two accented buttons for a rare action shouted over the strips.
const allOpen = () => !!model?.chains.length && model.chains.every((chain) => unfolded.has(chain.name));
const foldButton = tool('Expand all', '', () => foldAll(!allOpen()));
const updateFoldButton = () => {
	const open = allOpen();
	foldButton.textContent = open ? 'Collapse all' : 'Expand all';
	foldButton.title = open ? 'Fold every strip to its gain fader' : 'Unfold every strip: all its sliders';
	foldButton.disabled = !model?.chains.length;
};
const saveColorsBtn = tool('Save Colors', 'Write auto-assigned // @color comments into the song for chains without one', () => post({ type: 'assignColors' }));
tool('MIDI Mappings', 'Every knob mapped in this song: its CC and the line it moves', () => showMappings(true));
const resetMappings = tool('Reset MIDI', 'Take every .knob(...) and the knob snippet out of the song. Ctrl+Z in the editor brings them back', () => post({ type: 'unmapKnobs' }));
const main = app.appendChild(el('div', 'main'));
const strips = main.appendChild(el('div', 'strips'));
const cables = new CableLayer(strips);
// The Macro bar under the toolbar: 8 macro knobs, 8 snapshot slots and Morph.
const macroBar: MacroBar = new MacroBar({ strips, changed: () => macroBar.decorate(strips) });
app.insertBefore(macroBar.root, main);

// Dragging a synth, firmware, drum or sample from the Browser onto the Mixer appends a new `$name:` strip to the song.
let dropDepth = 0;
strips.addEventListener('dragenter', (event) => {
	const types = event.dataTransfer?.types;
	if (!types || (!types.includes(DROP_MIME) && !types.includes('text/plain'))) return;
	dropDepth++;
	strips.classList.add('drop-ready');
});
strips.addEventListener('dragleave', () => {
	dropDepth = Math.max(0, dropDepth - 1);
	if (dropDepth === 0) strips.classList.remove('drop-ready');
});
strips.addEventListener('dragover', (event) => {
	const types = event.dataTransfer?.types;
	if (!types || (!types.includes(DROP_MIME) && !types.includes('text/plain'))) return;
	event.preventDefault();
	if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
});
strips.addEventListener('drop', (event) => {
	dropDepth = 0;
	strips.classList.remove('drop-ready');
	const raw = event.dataTransfer?.getData(DROP_MIME);
	const text = event.dataTransfer?.getData('text/plain');
	if (!raw && !text) return;
	event.preventDefault();
	let id: string | undefined;
	let index: number | undefined;
	if (raw) {
		try {
			const parsed = JSON.parse(raw) as { id?: string; index?: number };
			id = parsed.id;
			index = parsed.index;
		} catch {
			// Fall back to text/plain + host's lastDrag.
		}
	}
	post({ type: 'dropItem', id, index, text: text || undefined });
});

// A drag from the Browser never gets here (see the drop relay in src/extension/browser.ts):
// the pointer coming in from outside the page is what the host matches to it.
window.addEventListener('pointerover', (event) => {
	if (event.relatedTarget !== null || event.buttons !== 0) return;
	post({ type: 'pointerEnter', onStrips: !!(event.target as Element | null)?.closest?.('.strips') });
});

let song: string | undefined;
/** The slider waiting for a CC (its knob button is red), by where its number starts. */
let learningFrom: number | undefined;
/** Knobs that wait for pickup: where they are, in slider units, by where the slider's number starts. */
const ghosts = new Map<number, number>();
let model: MixerModel | undefined;
let error: string | undefined;
/** The `.midi(...)` routes, the device strips and the LFOs of the song, sent with the model. */
let routing: MixerRouting | undefined;
/** The engine's clock of the song in front: the LFO drawer's playhead. */
let clock: ClockSnapshot | undefined;
/**
 * A fader is held. The model that comes back after each write would redraw the strips
 * and pull the fader out from under the pointer, so it waits until the fader is let go.
 */
let dragging = false;
let drawLater = false;
const release = () => {
	dragging = false;
	if (drawLater) {
		drawLater = false;
		draw();
	}
};
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);

/**
 * The number as it goes into the code: rounded to the step, so a drag writes `0.607` and
 * not `0.6070000000000001`. The step is the slider's own, or a thousandth of its range,
 * which is what upstream's slider uses.
 */
function formatValue(value: number, slider: MixerSlider): string {
	const step = slider.step ?? (slider.max - slider.min) / 1000;
	const decimals = step > 0 ? Math.max(0, Math.min(6, Math.ceil(-Math.log10(step)))) : 3;
	return String(Number(value.toFixed(decimals)));
}

window.addEventListener('message', (event: MessageEvent<ToMixer>) => {
	const message = event.data;
	switch (message.type) {
		case 'model':
			song = message.song;
			model = message.model;
			error = message.error;
			routing = message.routing;
			if (dragging) drawLater = true;
			else draw();
			if (mappings) showMappings(true);
			break;
		case 'playing':
			if (!message.on) clearScopes();
			break;
		case 'knobGhost':
			if (message.value === undefined) ghosts.delete(message.from);
			else ghosts.set(message.from, message.value);
			drawGhost(message.from);
			break;
		case 'knobLearning':
			learningFrom = message.from;
			for (const button of strips.querySelectorAll<HTMLElement>('.fader .knob[data-from]')) button.classList.toggle('learning', Number(button.dataset.from) === learningFrom);
			break;
		case 'sliderLive': {
			// Not while a fader is held: that move is the one coming back.
			const slider = !dragging && model?.sliders.find((s) => s.from === message.from);
			if (!slider) break;
			for (const input of strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
				input.value = String(message.value);
				updateSubFaderVisual(input, slider, message.value);
			}
			for (const out of strips.querySelectorAll(`output[data-slider="${slider.index}"]`)) out.textContent = formatValue(message.value, slider);
			break;
		}
		case 'scopes':
			drawScopes(message.scopes);
			break;
		case 'performance':
			macroBar.set(message.performance, message.keys, message.morph);
			break;
		case 'midiActivity':
			for (const key of message.keys) flashDevice(key);
			break;
		case 'clock':
			clock = message.clock;
			break;
		case 'view':
			setView(message.view);
			break;
		case 'groups':
			openGroups.clear();
			message.open.forEach((name) => openGroups.add(name));
			keep();
			draw();
			break;
		case 'show':
			unfolded.clear();
			message.unfold.forEach((name) => unfolded.add(name));
			keep();
			draw();
			break;
	}
});

/**
 * "Show MIDI Mappings": a modal list, as Live's MIDI Mappings: per knob its CC and the line
 * of code it moves, with Remove (the same as a second click on the knob button). It follows
 * the song while open.
 */
let mappings: HTMLElement | undefined;
function showMappings(open: boolean): void {
	mappings?.remove();
	mappings = undefined;
	if (!open) return;
	const back = app.appendChild(el('div', 'modal-back'));
	mappings = back;
	back.addEventListener('click', (event) => event.target === back && showMappings(false));
	const box = back.appendChild(el('div', 'modal'));
	const head = box.appendChild(el('div', 'modal-head'));
	head.appendChild(el('span', 'title', 'MIDI Mappings'));
	const close = head.appendChild(el('button', 'close', '\u00d7'));
	close.title = 'Close (Esc)';
	close.addEventListener('click', () => showMappings(false));
	const mapped = (model?.sliders ?? []).filter((s) => s.knob !== undefined);
	if (!mapped.length) {
		box.appendChild(el('div', 'note', 'No knob is mapped in this song. Click the knob button under a fader, or left of a line with a slider, then turn a knob.'));
		return;
	}
	const table = box.appendChild(el('table', 'mappings'));
	const header = table.appendChild(el('tr'));
	for (const name of ['CC', 'Line', 'Code', '']) header.appendChild(el('th', '', name));
	const perCC = new Map<number, number>();
	for (const slider of mapped) perCC.set(slider.knob!, (perCC.get(slider.knob!) ?? 0) + 1);
	const twice = [...perCC].filter(([, count]) => count > 1).map(([cc]) => cc);
	if (twice.length) box.insertBefore(el('div', 'note warn', `${twice.map((cc) => `CC ${cc}`).join(', ')} ${twice.length > 1 ? 'move' : 'moves'} more than one slider. That can be on purpose; if not, remove one.`), table);
	for (const slider of mapped) {
		const row = table.appendChild(el('tr', perCC.get(slider.knob!)! > 1 ? 'twice' : ''));
		row.appendChild(el('td', 'cc', String(slider.knob)));
		row.appendChild(el('td', 'line', slider.line === undefined ? '' : String(slider.line)));
		row.appendChild(el('td', 'code', slider.code ?? '')).title = slider.code ?? '';
		const remove = row.appendChild(el('td')).appendChild(el('button', 'remove', 'Remove'));
		remove.title = `Take .knob(${slider.knob}) off this slider`;
		remove.addEventListener('click', () => post({ type: 'knob', index: slider.index }));
	}
}
let colorPopover: HTMLElement | undefined;
function closeColorPopover(): void {
	colorPopover?.remove();
	colorPopover = undefined;
}
function openColorPopover(anchor: HTMLElement, chainIndex: number, chain: MixerChain): void {
	closeColorPopover();
	const pop = app.appendChild(el('div', 'color-popover'));
	colorPopover = pop;
	const grid = pop.appendChild(el('div', 'color-grid'));
	for (const swatch of TRACK_PALETTE) {
		const btn = grid.appendChild(el('button', `color-swatch${chain.color?.toLowerCase() === swatch.hex.toLowerCase() ? ' active' : ''}`));
		btn.style.background = swatch.hex;
		btn.title = `${swatch.name} (// @color ${swatch.name})`;
		btn.addEventListener('click', () => {
			post({ type: 'setColor', chain: chainIndex, color: swatch.name });
			closeColorPopover();
		});
	}
	const actions = pop.appendChild(el('div', 'color-actions'));
	const clear = actions.appendChild(el('button', '', 'Auto'));
	clear.title = 'Remove // @color comment and use automatic color';
	clear.addEventListener('click', () => {
		post({ type: 'setColor', chain: chainIndex, color: undefined });
		closeColorPopover();
	});
	const saveAll = actions.appendChild(el('button', '', 'Save all'));
	saveAll.title = 'Write // @color comments for all chains without one';
	saveAll.addEventListener('click', () => {
		post({ type: 'assignColors' });
		closeColorPopover();
	});
	const rect = anchor.getBoundingClientRect();
	const left = Math.min(window.innerWidth - 180, Math.max(6, rect.left));
	const top = Math.min(window.innerHeight - 110, rect.bottom + 4);
	pop.style.left = `${left}px`;
	pop.style.top = `${top}px`;
}
document.addEventListener('pointerdown', (event) => {
	if (colorPopover && !colorPopover.contains(event.target as Node)) closeColorPopover();
});
document.addEventListener('keydown', (event) => {
	if (event.key === 'Escape') {
		if (mappings) showMappings(false);
		closeColorPopover();
	}
});

function draw(): void {
	closeColorPopover();
	songName.textContent = song ?? 'No song';
	// Shown only when there is something to reset: greyed out, it was one more button to read past.
	resetMappings.hidden = !model?.sliders.some((s) => s.knob !== undefined);
	saveColorsBtn.disabled = !model?.chains.some((c) => !c.colorExplicit);
	staleNote.hidden = !error;
	staleNote.title = error ?? '';
	strips.classList.toggle('old', !!error);
	strips.querySelectorAll('.strip, .group, .empty, .devices-head, .add-device, .midi-note').forEach((node) => node.remove());
	updateFoldButton();
	viewButtons.forEach((button, i) => button.classList.toggle('on', (['all', 'chains', 'midi'] as const)[i] === view));
	strips.classList.toggle('view-midi', view === 'midi');
	strips.classList.toggle('view-chains', view === 'chains');
	macroBar.root.hidden = view === 'midi';
	// The empty label rows under a meter are there to line it up with the sliders of an unfolded strip.
	// With every strip folded nothing needs lining up, and the rows only took height from the meters.
	strips.classList.toggle('any-open', !!model?.chains.some((chain) => unfolded.has(chain.name)) || unfolded.has(MASTER));
	strips.appendChild(masterStrip(model));
	if (!model) {
		strips.appendChild(el('div', 'empty', song ? '' : 'Open a .strudel file to see its chains here.'));
		cables.set([]);
		return report();
	}
	if (!model.chains.length && !model.global.length) strips.appendChild(el('div', 'empty', 'This song has no chains. A chain is a line that starts with $: or name:'));

	const ducked = new Set(model.ducks.map((duck) => duck.to).filter((to) => to !== undefined));
	const jacks: { out: Element[]; in: Element[] } = { out: [], in: [] };
	midiJacks = [];
	memberJacks = new Map();
	model.chains.forEach((chain, index) => {
		const group = (model!.stacks ?? []).find((g) => g.chain === index && g.member === undefined);
		const { strip, out, input, midi } = chainStrip(model!, group ? ownSliders(model!, chain, index) : chain, index, ducked.has(index));
		jacks.out[index] = out!;
		jacks.in[index] = input!;
		if (midi) midiJacks[index] = midi;
		strips.appendChild(group ? groupBox(model!, chain, index, group, strip) : strip);
	});
	outJacks = jacks.out;
	deviceJacks = new Map();
	if (view !== 'chains') drawDevices();
	drawnMidi = (routing?.routes ?? [])
		.filter((route) => route.port !== undefined && route.channel !== undefined && midiJacks[route.chain] && deviceJacks.has(deviceKeyOf(route.port, route.channel)))
		.map((route) => ({
			key: `midi:${model!.chains[route.chain]?.name}>${deviceKeyOf(route.port!, route.channel!)}`,
			from: midiJacks[route.chain],
			to: deviceJacks.get(deviceKeyOf(route.port!, route.channel!))!,
			kind: 'midi',
			label: `ch ${route.channel}`,
		}));
	drawnCables = view === 'midi' ? [] : model.ducks
		.filter((duck) => duck.to !== undefined && jacks.out[duck.from] && jacks.in[duck.to])
		.map((duck) => ({
			key: `${cableKey(duck.from, duck.to!, duck.orbit)}${duck.member === undefined ? '' : `/${duck.member}`}`,
			from: jacks.out[duck.from],
			// A cable to one member of a stack lands on that member's jack while the group is open, else on the group's.
			to: (duck.member !== undefined && memberJacks.get(duck.member)) || jacks.in[duck.to!],
			kind: 'sidechain',
			fromChain: duck.from,
			label: `orbit ${duck.orbit}`,
			color: model!.chains[duck.to!]?.color,
		}));
	drawCables();
	// A redraw makes new faders: the dim handles of waiting knobs go on them again.
	for (const from of ghosts.keys()) drawGhost(from);
	macroBar.decorate(strips);
	report();
}

// ---- MIDI device strips -----------------------------------------------------------------

const deviceKeyOf = (port: string, channel: number) => `${port}#${channel}`;
const portLabel = (port: string) => port || 'first output';
let midiJacks: Element[] = [];
let deviceJacks = new Map<string, Element>();
let drawnMidi: CableSpec[] = [];

/** The strips of the MIDI devices, at the right of the parts: one per port and channel, and `+ device` last. */
function drawDevices(): void {
	const devices = routing?.devices ?? [];
	const head = strips.appendChild(el('div', 'devices-head'));
	head.title = 'MIDI devices: drag the purple jack of a part onto one to send its notes there';
	if (routing && !routing.midiAvailable) {
		const note = strips.appendChild(el('div', 'midi-note', 'Hardware MIDI needs desktop VS Code. Here the extension runs on a remote machine and cannot reach your MIDI devices.'));
		note.title = 'In a Codespace or another remote window, the MIDI bridge runs where the extension host runs, not on your computer.';
	}
	for (const device of devices) {
		const { strip, jack } = deviceStrip(device);
		strips.appendChild(strip);
		deviceJacks.set(device.key, jack);
	}
	const add = strips.appendChild(el('button', 'add-device', '+ device'));
	add.title = 'Add a strip for a MIDI output and channel. It stays until the window closes, also when no part uses it yet';
	add.addEventListener('click', () => openAddDevice(add));
}

function deviceStrip(device: MidiDevice): { strip: HTMLElement; jack: Element } {
	const strip = el('section', `strip device${device.inCode ? '' : ' unused'}`);
	strip.dataset.device = device.key;
	strip.appendChild(el('span', 'color-bar'));
	const head = strip.appendChild(el('header'));
	const led = head.appendChild(el('span', 'activity-led midi-led'));
	led.dataset.device = device.key;
	led.title = 'Notes going out to this port and channel';
	head.appendChild(el('span', 'name', portLabel(device.port))).title = device.port ? `MIDI output ${device.port}` : '.midi() without a port: the first MIDI output (an IAC port first, on a Mac)';
	const body = strip.appendChild(el('div', 'device-body'));
	const channel = body.appendChild(el('label', 'channel'));
	channel.appendChild(el('span', '', 'Channel'));
	const select = channel.appendChild(el('select'));
	for (let n = 1; n <= 16; n++) select.appendChild(el('option', '', String(n))).value = String(n);
	select.value = String(device.channel);
	select.title = device.chains.length ? 'The MIDI channel. Changing it changes it in every part routed here' : 'The MIDI channel of this strip';
	select.addEventListener('change', () => post({ type: 'midiRetune', port: device.port, from: device.channel, to: Number(select.value) }));
	const parts = device.chains.map((c) => model?.chains[c]?.name).filter(Boolean);
	body.appendChild(el('div', 'note', parts.length ? parts.join(', ') : 'no part yet'));
	if (!device.inCode) {
		const remove = body.appendChild(el('button', 'small', 'Remove'));
		remove.title = 'No part uses this strip: take it away';
		remove.addEventListener('click', () => post({ type: 'midiDevice', port: device.port, channel: device.channel, remove: true }));
	}
	const foot = strip.appendChild(el('footer'));
	const socket = foot.appendChild(jack(device.chains.length > 0, `MIDI in of ${portLabel(device.port)}, channel ${device.channel}`));
	socket.classList.add('midi');
	return { strip, jack: socket };
}

/** Flashes the LED of a device strip for a note that is heard now. */
const flashTimers = new Map<string, ReturnType<typeof setTimeout>>();
function flashDevice(key: string): void {
	const led = strips.querySelector<HTMLElement>(`.midi-led[data-device="${CSS.escape(key)}"]`);
	if (!led) return;
	led.classList.add('lit');
	clearTimeout(flashTimers.get(key));
	flashTimers.set(key, setTimeout(() => led.classList.remove('lit'), 90));
}

let addPopover: HTMLElement | undefined;
function openAddDevice(anchor: HTMLElement): void {
	addPopover?.remove();
	const pop = document.body.appendChild(el('div', 'popover add-device-pop'));
	addPopover = pop;
	pop.appendChild(el('div', 'pop-title', 'Add a MIDI strip'));
	const portRow = pop.appendChild(el('label', 'lfo-field'));
	portRow.appendChild(el('span', '', 'Port'));
	const port = portRow.appendChild(el('input', 'text'));
	port.setAttribute('list', 'midi-ports');
	const list = pop.appendChild(el('datalist'));
	list.id = 'midi-ports';
	for (const name of routing?.ports ?? []) list.appendChild(el('option')).value = name;
	port.value = routing?.ports[0] ?? '';
	port.placeholder = 'the name of a MIDI output';
	const channelRow = pop.appendChild(el('label', 'lfo-field'));
	channelRow.appendChild(el('span', '', 'Channel'));
	const channel = channelRow.appendChild(el('select'));
	for (let n = 1; n <= 16; n++) channel.appendChild(el('option', '', String(n))).value = String(n);
	if (!routing?.ports.length) pop.appendChild(el('div', 'note', routing?.midiAvailable === false ? 'No MIDI here: hardware MIDI needs desktop VS Code.' : 'No MIDI output found yet. Type a name: the strip waits for it.'));
	const actions = pop.appendChild(el('div', 'pop-actions'));
	actions.appendChild(el('span', 'spacer'));
	const cancel = actions.appendChild(el('button', 'tool', 'Cancel'));
	cancel.addEventListener('click', () => pop.remove());
	const add = actions.appendChild(el('button', 'tool accent', 'Add'));
	add.addEventListener('click', () => {
		post({ type: 'midiDevice', port: port.value.trim(), channel: Number(channel.value) });
		pop.remove();
	});
	const rect = anchor.getBoundingClientRect();
	place(pop, { left: rect.left, bottom: rect.bottom, top: rect.top });
	port.focus();
}
document.addEventListener('pointerdown', (event) => {
	if (addPopover?.isConnected && !addPopover.contains(event.target as Node)) addPopover.remove();
});

// ---- MIDI cable drags -------------------------------------------------------------------

/**
 * The purple cable in the hand, from the midi jack of a part. `pulled`: the part's cable
 * taken off its device strip; dropped on nothing it leaves the code.
 */
let heldMidi: { chain: number; pulled?: string; ghost: HTMLElement; over?: string } | undefined;

function startMidiDrag(event: PointerEvent, chain: number, pulled?: string): void {
	if (event.button !== 0 || !model || error) return;
	event.preventDefault();
	event.stopPropagation();
	heldMidi = { chain, pulled, ghost: strips.appendChild(el('div', 'ghost')) };
	dragging = true;
	moveMidiDrag(event);
	window.addEventListener('pointermove', moveMidiDrag);
	window.addEventListener('pointerup', endMidiDrag, { once: true });
}

function moveMidiDrag(event: PointerEvent): void {
	if (!heldMidi) return;
	const box = strips.getBoundingClientRect();
	heldMidi.ghost.style.left = `${event.clientX - box.left + strips.scrollLeft}px`;
	heldMidi.ghost.style.top = `${event.clientY - box.top + strips.scrollTop}px`;
	const device = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.strip.device[data-device]');
	heldMidi.over = device?.dataset.device;
	strips.querySelectorAll('.drop-ok').forEach((node) => node.classList.remove('drop-ok'));
	if (device && heldMidi.over !== heldMidi.pulled) device.classList.add('drop-ok');
	drawCables();
}

function endMidiDrag(): void {
	window.removeEventListener('pointermove', moveMidiDrag);
	const done = heldMidi;
	heldMidi = undefined;
	done?.ghost.remove();
	strips.querySelectorAll('.drop-ok').forEach((node) => node.classList.remove('drop-ok'));
	if (done) {
		const device = routing?.devices.find((d) => d.key === done.over);
		if (device && done.over !== done.pulled) post({ type: 'midiRoute', chain: done.chain, port: device.port, channel: device.channel });
		else if (!done.over && done.pulled) post({ type: 'unmidi', chain: done.chain });
	}
	drawCables();
}

// ---- scopes -----------------------------------------------------------------------------

let scopesIdle: ReturnType<typeof setTimeout> | undefined;

/** The last levels of each chain, newest last: the pump meter scrolls them from right to left. */
const HISTORY = 48;
const histories = new Map<string, number[]>();

/** The strip of a chain by the label its notes carry: `$kick`, `$#1` for the second `$:`, empty for a bare song. */
function chainOf(label: string): number {
	if (!model) return -1;
	const anonymous = /^\$#(\d+)$/.exec(label);
	if (anonymous) return model.chains.map((chain, index) => (chain.label === '$' ? index : -1)).filter((index) => index >= 0)[Number(anonymous[1])] ?? -1;
	return model.chains.findIndex((chain) => chain.label === label);
}

/** Each chain's level joins its history, pulses its activity LED and duck cables, and redraws its scope. */
function drawScopes(frames: ScopeFrame[]): void {
	if (!model) return;
	feedMeters(frames);
	for (const frame of frames) {
		if (frame.chain === '@master') continue;
		const history = histories.get(frame.chain) ?? [];
		history.push(frame.level);
		if (history.length > HISTORY) history.shift();
		histories.set(frame.chain, history);
		const chain = chainOf(frame.chain);
		if (chain < 0) continue;
		const led = strips.querySelector<HTMLElement>(`.activity-led[data-chain="${chain}"]`);
		if (led) {
			const active = frame.level > 0.05;
			led.classList.toggle('lit', active);
			led.style.opacity = active ? String(Math.min(1, 0.35 + frame.level * 0.85)) : '';
		}
		if (frame.level > 0.2 && model.chains[chain]?.ducks?.length) {
			cables.pulseFrom(chain);
		}
		if (!model.chains[chain].scope) continue;
		const canvas = strips.querySelector<HTMLCanvasElement>(`canvas.scope[data-chain="${chain}"]`);
		if (canvas) drawWave(canvas, history);
	}
	// No frames for a while (stopped): the lines go flat.
	clearTimeout(scopesIdle);
	scopesIdle = setTimeout(clearScopes, 500);
}

/** A pump line with a soft vertical gradient fill beneath it, from the bottom up. */
function drawWave(canvas: HTMLCanvasElement, history: number[]): void {
	if (!canvas.isConnected) return;
	const style = getComputedStyle(canvas);
	const width = (canvas.width = Math.max(1, canvas.clientWidth * devicePixelRatio));
	const height = (canvas.height = Math.max(1, canvas.clientHeight * devicePixelRatio));
	const g = canvas.getContext('2d')!;
	g.clearRect(0, 0, width, height);
	const color = style.color;
	const points = history.length > 1 ? history : [0, 0];
	const bottom = height - 2 * devicePixelRatio;
	const coords = points.map((value, i) => ({
		x: width - ((points.length - 1 - i) / (HISTORY - 1)) * width,
		y: bottom - Math.min(1, value) * (bottom - 2 * devicePixelRatio),
	}));
	if (history.length > 1) {
		g.beginPath();
		g.moveTo(coords[0].x, bottom);
		coords.forEach((p) => g.lineTo(p.x, p.y));
		g.lineTo(coords[coords.length - 1].x, bottom);
		g.closePath();
		const fill = g.createLinearGradient(0, 0, 0, bottom);
		fill.addColorStop(0, color);
		fill.addColorStop(1, 'transparent');
		g.save();
		g.globalAlpha = 0.28;
		g.fillStyle = fill;
		g.fill();
		g.restore();
	}
	g.strokeStyle = color;
	g.lineWidth = 1.5 * devicePixelRatio;
	g.beginPath();
	coords.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
	g.stroke();
}

function clearScopes(): void {
	histories.clear();
	for (const state of meterStates.values()) state.left = state.right = -Infinity;
	drawMeters();
	strips.querySelectorAll<HTMLElement>('.activity-led').forEach((led) => {
		led.classList.remove('lit');
		led.style.opacity = '';
	});
	strips.querySelectorAll<HTMLCanvasElement>('canvas.scope').forEach((canvas) => drawWave(canvas, []));
}

// ---- cable drags ------------------------------------------------------------------------

const cableKey = (from: number, to: number, orbit: number) => `${model!.chains[from]?.name}>${model!.chains[to]?.name}@${orbit}`;
let outJacks: Element[] = [];
let drawnCables: CableSpec[] = [];
/**
 * The cable in the hand. `pulled`: a cable taken off its strip, which is hidden while it
 * is held and leaves its orbit when dropped on nothing. The loose end is `ghost`, a
 * marker under the pointer, so the cable layer draws it like any cable.
 */
let held: { from: number; pulled?: { orbit: number; to: number }; ghost: HTMLElement; over?: number; ok: boolean } | undefined;

/** The cables of the model, without the one in the hand, and the one in the hand. */
function drawCables(): void {
	const hidden = held?.pulled && cableKey(held.from, held.pulled.to, held.pulled.orbit);
	const specs = drawnCables.filter((spec) => spec.key !== hidden);
	if (held && outJacks[held.from]) specs.push({ key: 'drag', from: outJacks[held.from], to: held.ghost, kind: 'drag' });
	const pulledMidi = heldMidi?.pulled !== undefined && `midi:${model?.chains[heldMidi.chain]?.name}>${heldMidi.pulled}`;
	specs.push(...drawnMidi.filter((spec) => spec.key !== pulledMidi));
	if (heldMidi && midiJacks[heldMidi.chain]) specs.push({ key: 'mididrag', from: midiJacks[heldMidi.chain], to: heldMidi.ghost, kind: 'mididrag' });
	cables.set(specs);
}

/** Whether the strip of `to` takes a cable from `from`, by the same rules the host edits by. */
function accepts(from: number, to: number): boolean {
	const ducker = model?.chains[from];
	const target = model?.chains[to];
	return !!ducker && !!target && from !== to && !ducker.duckUnknown && target.orbit !== undefined;
}

function startDrag(event: PointerEvent, from: number, pulled?: { orbit: number; to: number }): void {
	if (event.button !== 0 || !model || error) return;
	event.preventDefault();
	event.stopPropagation();
	held = { from, pulled, ghost: strips.appendChild(el('div', 'ghost')), ok: false };
	// Redraws of the model wait until the cable is dropped, as they do for a fader.
	dragging = true;
	moveDrag(event);
	window.addEventListener('pointermove', moveDrag);
	window.addEventListener('pointerup', endDrag, { once: true });
}

function moveDrag(event: PointerEvent): void {
	if (!held) return;
	const box = strips.getBoundingClientRect();
	held.ghost.style.left = `${event.clientX - box.left + strips.scrollLeft}px`;
	held.ghost.style.top = `${event.clientY - box.top + strips.scrollTop}px`;
	const strip = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.strip[data-chain]');
	held.over = strip ? Number(strip.dataset.chain) : undefined;
	held.ok = held.over !== undefined && accepts(held.from, held.over);
	strips.querySelectorAll('.drop-ok, .drop-refused').forEach((node) => node.classList.remove('drop-ok', 'drop-refused'));
	// Red on any strip that refuses, the strip of the jack itself too. Neutral only where a
	// pulled cable came from: dropping it there puts it back as it was.
	const back = held.pulled !== undefined && held.over === held.pulled.to;
	if (strip && !back) strip.classList.add(held.ok ? 'drop-ok' : 'drop-refused');
	strips.classList.toggle('refusing', !!strip && !back && !held.ok);
	drawCables();
}

function endDrag(): void {
	window.removeEventListener('pointermove', moveDrag);
	const done = held;
	held = undefined;
	done?.ghost.remove();
	strips.querySelectorAll('.drop-ok, .drop-refused').forEach((node) => node.classList.remove('drop-ok', 'drop-refused'));
	strips.classList.remove('refusing');
	if (done) {
		const back = done.pulled && done.over === done.pulled.to;
		if (done.over !== undefined && done.ok && !back) post({ type: 'duck', from: done.from, to: done.over, move: done.pulled?.orbit });
		else if (done.over === undefined && done.pulled) post({ type: 'unduck', from: done.from, orbit: done.pulled.orbit });
	}
	drawCables();
}


// ---- stack groups (#6b) -----------------------------------------------------------------

/** The jacks of member strips, by `StackMember.index`: a duck cable to one member lands there. */
let memberJacks = new Map<number, Element>();

/** The sliders a stack's members use are on the member strips: the group strip keeps the part's own, its outer gain. */
function ownSliders(m: MixerModel, chain: MixerChain, index: number): MixerChain {
	const inner = new Set(m.members.filter((member) => member.chain === index).flatMap((member) => [member.gain, ...member.controls]).filter((i) => i !== undefined));
	return { ...chain, gain: chain.gain !== undefined && !inner.has(chain.gain) ? chain.gain : undefined, controls: chain.controls.filter((i) => !inner.has(i)) };
}

/**
 * A part made of `stack(...)`, as a group track of Live: the part's strip (name, M, S, the outer gain) and, unfolded,
 * a strip per member inside the group's border. A member that is a `stack(...)` is a group of its own.
 */
function groupBox(m: MixerModel, chain: MixerChain, index: number, group: StackGroup, strip: HTMLElement): HTMLElement {
	const box = el('div', 'group');
	box.dataset.group = chain.name;
	if (chain.color) box.style.setProperty('--track-color', chain.color);
	const open = openGroups.has(chain.name);
	box.classList.toggle('open', open);
	box.appendChild(strip);
	strip.classList.add('group-strip');
	const toggle = el('button', 'group-toggle', `${open ? '\u25BE' : '\u25B8'} ${group.members.length} in stack`);
	toggle.title = open ? 'Fold the group: only the part' : 'Unfold the group: a strip for each pattern of the stack';
	toggle.addEventListener('click', () => {
		if (open) openGroups.delete(chain.name);
		else openGroups.add(chain.name);
		keep();
		draw();
	});
	strip.insertBefore(toggle, strip.querySelector('.body'));
	if (open) box.appendChild(membersBox(m, chain, index, group));
	return box;
}

function membersBox(m: MixerModel, chain: MixerChain, index: number, group: StackGroup): HTMLElement {
	const row = el('div', 'group-members');
	for (const member of group.members.map((i) => m.members[i])) {
		const strip = memberStrip(m, chain, index, member);
		if (member.stack === undefined) {
			row.appendChild(strip);
			continue;
		}
		// A nested stack: its own strip, and its members beside it when unfolded.
		const nested = el('div', 'group nested');
		nested.appendChild(strip);
		const key = `${chain.name}/${member.index}`;
		const open = openGroups.has(key);
		nested.classList.toggle('open', open);
		const toggle = el('button', 'group-toggle', `${open ? '\u25BE' : '\u25B8'} ${m.stacks[member.stack].members.length} in stack`);
		toggle.addEventListener('click', () => {
			if (open) openGroups.delete(key);
			else openGroups.add(key);
			keep();
			draw();
		});
		strip.insertBefore(toggle, strip.querySelector('.body'));
		if (open) nested.appendChild(membersBox(m, chain, index, m.stacks[member.stack]));
		row.appendChild(nested);
	}
	return row;
}

/** The strip of one member: its name, its own faders, M and S that write `.hush()`, and a jack for its cables. */
function memberStrip(m: MixerModel, chain: MixerChain, index: number, member: StackMember): HTMLElement {
	const key = `${chain.name}/${member.index}:faders`;
	const sliders = [member.gain, ...member.controls].filter((i): i is number => i !== undefined);
	const open = unfolded.has(key);
	const strip = el('section', `strip member${open ? ' open' : ''}${member.muted ? ' muted' : ''}`);
	strip.dataset.member = String(member.index);
	if (chain.color) strip.style.setProperty('--track-color', chain.color);
	strip.appendChild(el('span', 'color-bar member-bar'));
	const head = strip.appendChild(el('header'));
	const fold = head.appendChild(el('button', 'fold', open ? '\u25BE' : '\u25B8'));
	fold.title = open ? 'Fold: only its gain fader' : 'Unfold: every slider of this pattern';
	fold.disabled = sliders.length <= (member.gain === undefined ? 0 : 1);
	fold.addEventListener('click', () => {
		if (open) unfolded.delete(key);
		else unfolded.add(key);
		keep();
		draw();
	});
	const name = head.appendChild(el('button', 'name', member.name));
	name.title = `A pattern of the stack of ${chain.name}. Click to show the part in the code`;
	name.addEventListener('click', () => post({ type: 'reveal', chain: index }));
	const body = strip.appendChild(el('div', 'body'));
	const faders = body.appendChild(el('div', 'faders'));
	const shown = open ? sliders : member.gain !== undefined ? [member.gain] : [];
	for (const i of shown) faders.appendChild(fader(m.sliders[i], index));
	if (!shown.length) faders.appendChild(el('div', 'member-empty', 'no slider'));
	const ms = strip.appendChild(el('div', 'ms'));
	const siblings = m.stacks[member.parent].members.filter((i) => i !== member.index).map((i) => m.members[i]);
	const soloed = !member.muted && siblings.length > 0 && siblings.every((s) => s.muted);
	const button = (text: string, on: boolean, which: 'mute' | 'solo', title: string) => {
		const b = ms.appendChild(el('button', `badge ${which === 'mute' ? 'm' : 's'}${on ? ' on' : ''}`, text));
		b.title = title;
		b.disabled = !member.mutable;
		if (!member.mutable) b.title = 'This pattern cannot take .hush(): a single-quoted string is a plain string. Write it as a call or a "mini-notation" string';
		b.addEventListener('click', () => post({ type: 'member', member: member.index, button: which }));
	};
	button('M', member.muted, 'mute', member.muted ? 'Muted: .hush() at its end. Click to take it off' : 'Mute: writes .hush() at the end of this pattern');
	button('S', soloed, 'solo', soloed ? 'Solo in the stack: the other patterns are hushed. Click to bring them back' : 'Solo in the stack: writes .hush() on the other patterns');
	const foot = strip.appendChild(el('footer'));
	const cabled = m.ducks.some((d) => d.member === member.index);
	const socket = foot.appendChild(jack(cabled, `Orbit ${member.orbit ?? 'unknown'}${cabled ? ': ducked on this pattern' : ''}`));
	memberJacks.set(member.index, socket);
	return strip;
}

function chainStrip(m: MixerModel, chain: MixerChain, index: number, isDucked: boolean): { strip: HTMLElement; out?: Element; input?: Element; midi?: Element } {
	const open = unfolded.has(chain.name);
	const sliders = [chain.gain, ...chain.controls].filter((i) => i !== undefined);
	const strip = el('section', `strip${open ? ' open' : ''}${chain.muted ? ' muted' : ''}${chain.solo ? ' solo' : ''}`);
	strip.dataset.chain = String(index);
	if (chain.color) strip.style.setProperty('--track-color', chain.color);

	const colorBar = strip.appendChild(el('button', 'color-bar'));
	colorBar.title = `Track color: ${chain.colorName ?? chain.color ?? 'auto'}${chain.colorExplicit ? '' : ' (auto)'}. Click to change`;
	colorBar.addEventListener('click', (event) => {
		event.stopPropagation();
		openColorPopover(colorBar, index, chain);
	});

	const head = strip.appendChild(el('header'));
	const fold = head.appendChild(el('button', 'fold', open ? '▾' : '▸'));
	fold.title = open ? 'Fold: only the gain fader' : 'Unfold: every slider of the chain';
	fold.disabled = sliders.length <= (chain.gain === undefined ? 0 : 1);
	fold.addEventListener('click', () => {
		if (open) unfolded.delete(chain.name);
		else unfolded.add(chain.name);
		keep();
		draw();
	});
	const led = head.appendChild(el('span', 'activity-led'));
	led.dataset.chain = String(index);
	led.title = 'Chain note activity';
	// A bare chain (a song without labels, as most snippets) is the whole song: it takes the file's name.
	const name = head.appendChild(el('button', 'name', chain.bare && song ? song.replace(/\.strudel$/, '') : chain.name));
	name.title = chain.bare
		? 'The whole song: it has no labels, so its last expression is what plays. Click to show it in the code'
		: `${chain.label}:  -  click to show it in the code${chain.nameRule !== 'label' ? `\n(named from: ${chain.nameRule})` : ''}`;
	name.addEventListener('click', () => post({ type: 'reveal', chain: index }));

	const body = strip.appendChild(el('div', 'body'));
	const faders = body.appendChild(el('div', 'faders'));
	const shown = open ? sliders : chain.gain !== undefined ? [chain.gain] : [];
	const toggleGain = () => post({ type: 'toggle', chain: index, button: 'gain' });
	for (const i of shown) {
		const isGain = i === chain.gain;
		const box = faders.appendChild(fader(m.sliders[i!], index, isGain));
		// The gain fader sits on the chain's level meter, as in Live's mixer, with no text: its value is over the scope.
		if (isGain) {
			// Blank rows, but a shared gain still says so: two strips on one gain move together.
			box.querySelectorAll(box.classList.contains('shared') ? '.label, .value' : '.label, .detail, .value').forEach((node) => node.classList.add('blank'));
			addMeter(box, String(index));
			clickToToggle(box.querySelector('input')!, toggleGain, 'Drag to set the gain. Click the triangle to take the gain fader out of the code');
		}
	}
	// No gain fader: the meter still shows the chain, and a dim triangle at the bottom puts one in the code.
	if (chain.gain === undefined) {
		const box = faders.insertBefore(el('div', 'fader off'), faders.firstChild);
		addMeter(box, String(index));
		const off = box.querySelector('.meter-well')!.appendChild(el('button', 'off-thumb'));
		off.title = 'No gain fader. Click to put one in the code';
		off.addEventListener('click', toggleGain);
		blankRows(box);
	}

	// The LFOs of the part: a chip each, to change or remove it.
	const lfos = (routing?.lfos ?? []).filter((lfo) => lfo.chain === index);
	if (lfos.length) {
		const row = strip.appendChild(el('div', 'lfos'));
		for (const lfo of lfos) {
			const chip = row.appendChild(el('button', 'lfo-chip', `~ ${lfo.call ?? 'lfo'}`));
			chip.title = `${lfo.call ?? 'A value'} follows ${lfo.shape} over ${lfo.period} cycles, ${lfo.min} to ${lfo.max} (in place of ${lfo.source}). Click to change or remove it`;
			chip.addEventListener('click', () => {
				const rect = chip.getBoundingClientRect();
				openLfo({ title: `${lfo.call ?? 'value'} of ${chain.name}`, initial: lfo, existing: lfo.index }, { left: rect.left, bottom: rect.bottom, top: rect.top }, () => clock);
			});
		}
	}

	// M and S side by side above the scope, harmonized amber (M) and vivid blue (S).
	const ms = strip.appendChild(el('div', 'ms'));
	const button = (text: string, on: boolean, title: string, which: 'mute' | 'solo') => {
		const cls = which === 'mute' ? 'm' : 's';
		const b = ms.appendChild(el('button', `badge ${cls}${on ? ' on' : ''}`, text));
		b.title = title;
		b.addEventListener('click', () => post({ type: 'toggle', chain: index, button: which }));
		if (chain.bare) {
			b.disabled = true;
			b.title = 'No label to mute or solo: put $: in front of the line to make it a chain';
		}
	};
	button('M', chain.muted, chain.muted ? `Muted: the label ${chain.label} starts or ends with _. Click to unmute` : 'Mute: writes _ in front of the label', 'mute');
	button('S', chain.solo, chain.solo ? `Solo: the label ${chain.label} starts with S. Click to end the solo` : 'Solo: writes S in front of the label', 'solo');

	// The chain's scope under its faders. With `._scope()` in the chain it is green and moves
	// while the song plays; without, a gray flat line, and a click adds the `._scope()`, as
	// G does for the gain. A click on a green one takes it out again.
	const scopeBox = strip.appendChild(el('div', 'scope-box'));
	const scope = scopeBox.appendChild(el('canvas', `scope${chain.scope ? '' : ' off'}`));
	// The gain's value, over the scope. A fader move updates it, as it updates every output of its slider.
	if (chain.gain !== undefined) {
		const gain = m.sliders[chain.gain];
		const value = scopeBox.appendChild(el('output', 'scope-value', String(gain.value)));
		value.dataset.slider = String(gain.index);
		value.title = `Gain${gain.constant ? ` (${gain.constant})` : ''}`;
	}
	scope.dataset.chain = String(index);
	scope.title = chain.scope ? 'Scope of the chain (._scope()). Click to take it out of the code' : 'No scope. Click to add ._scope() to the chain';
	scope.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'scope' }));
	requestAnimationFrame(() => drawWave(scope, []));
	const foot = strip.appendChild(el('footer'));
	// The orbit is said in the jack's tooltip, with what the jack does.
	const orbitText = chain.orbit === undefined ? 'Orbit: not a number we can read here' : `Orbit ${chain.orbit}: room and delay are shared per orbit`;
	// One jack per strip, as the maintainer asked: the cables this chain sends (its duck)
	// start here, and the cables that duck it end here. A drag from a jack where a cable
	// ends pulls that cable off; from a jack with none, or with Alt held, it starts a new one.
	const ducks = chain.ducks ?? [];
	const sends = m.ducks.some((d) => d.from === index && d.to !== undefined);
	const incoming = m.ducks.find((d) => d.to === index);
	const said = [
		orbitText,
		chain.duckUnknown ? 'Ducks: orbits not readable, edit them in the code' : ducks.length ? `Ducks orbits ${ducks.join(', ')}` : '',
		incoming ? `Ducked by ${m.chains[incoming.from]?.name} on orbit ${incoming.orbit}. Drag to pull that cable off; Alt+drag for a new cable` : 'Drag onto another strip to duck it',
	].filter(Boolean);
	const socket = foot.appendChild(jack(sends || isDucked, said.join('.\n')));
	socket.addEventListener('pointerdown', (event) => {
		const pointer = event as PointerEvent;
		if (incoming && !pointer.altKey) startDrag(pointer, incoming.from, { orbit: incoming.orbit, to: index });
		else startDrag(pointer, index);
	});
	const out: Element = socket;
	const input: Element = socket;
	// The purple MIDI jack, in ALL and MIDI: its cable goes to the device strip of the part's `.midi(...)`.
	let midi: Element | undefined;
	if (view !== 'chains') {
		const route = routing?.routes.find((r) => r.chain === index);
		const known = route && route.port !== undefined && route.channel !== undefined;
		const title = route
			? known
				? `MIDI out to ${portLabel(route.port!)}, channel ${route.channel}. Drag onto another device strip to move it, onto nothing to take it out of the code`
				: 'MIDI out: the port or channel is not a plain value we can read, edit it in the code'
			: 'MIDI out: drag onto a device strip to send this part\'s notes there';
		midi = foot.appendChild(jack(!!route, title));
		midi.classList.add('midi');
		midi.addEventListener('pointerdown', (event) => {
			if (route && !known) return;
			startMidiDrag(event as PointerEvent, index, known ? deviceKeyOf(route!.port!, route!.channel!) : undefined);
		});
	}
	const empty = m.ducks.filter((d) => d.from === index && d.to === undefined).map((d) => `orbit ${d.orbit} (empty)`);
	if (chain.duckUnknown) empty.push('orbits not readable');
	if (empty.length) foot.appendChild(el('div', 'note', empty.join(', ')));
	return { strip, out, input, midi };
}

/**
 * Every fader has the same rows, so faders, names and knob buttons line up across the
 * strips (the maintainer, 2026-11-22): a top row (the peak of a metered fader, else empty),
 * the track (it takes the free height of the strip, so plain and metered tracks match), the label, the
 * detail and the value (blank but there on a gain fader, whose value is over the scope), and
 * the knob button.
 */
/**
 * `chain`: the strip it is drawn in. A slider that other strips use too says so under it
 * ("shared with oh"), and one that nothing uses is dimmed: the maintainer took both for
 * bugs (2026-11-22).
 */
/** Updates the custom recessed sub-control fader fill bar and cap thumb position. */
function updateSubFaderVisual(input: HTMLInputElement, slider: MixerSlider, value: number): void {
	const well = input.closest('.sub-well');
	if (!well) return;
	const fill = well.querySelector<HTMLElement>('.sub-fill');
	const cap = well.querySelector<HTMLElement>('.sub-cap');
	const span = slider.max - slider.min || 1;
	const share = Math.max(0, Math.min(1, (value - slider.min) / span));
	const bipolar = slider.label.toLowerCase() === 'pan' || (slider.min < 0 && slider.max > 0);
	if (fill) {
		if (bipolar) {
			const mid = slider.min < 0 && slider.max > 0 ? (0 - slider.min) / span : 0.5;
			const lo = Math.min(share, mid);
			const hi = Math.max(share, mid);
			fill.style.bottom = `${lo * 100}%`;
			fill.style.height = `${Math.max(1, (hi - lo) * 100)}%`;
		} else {
			fill.style.bottom = '0%';
			fill.style.height = `${share * 100}%`;
		}
	}
	if (cap) {
		cap.style.top = `calc(5px + (100% - 10px) * ${1 - share})`;
	}
}

function fader(slider: MixerSlider, chain?: number, metered = false): HTMLElement {
	const others = (slider.chains ?? []).filter((c) => c !== chain).map((c) => model?.chains[c]?.name).filter(Boolean);
	const box = el('div', `fader${slider.unused ? ' unused' : ''}${others.length ? ' shared' : ''}`);
	box.appendChild(el('span', 'top'));
	const input = el('input');
	input.type = 'range';
	input.min = String(slider.min);
	input.max = String(slider.max);
	input.step = String(slider.step ?? (slider.max - slider.min) / 1000);
	input.value = String(slider.value);
	input.dataset.slider = String(slider.index);
	if (metered) {
		box.appendChild(input);
	} else {
		const well = box.appendChild(el('div', 'sub-well'));
		const track = well.appendChild(el('div', 'sub-track'));
		track.appendChild(el('div', 'sub-fill'));
		well.appendChild(el('div', 'sub-cap'));
		well.appendChild(input);
		updateSubFaderVisual(input, slider, slider.value);
	}
	box.title = `${slider.label}${slider.constant ? ` (${slider.constant})` : ''}: from ${slider.min} to ${slider.max}. Changes the sound at once and the number in the code after a moment.`;
	box.appendChild(el('span', 'label', slider.label));
	const detail = slider.unused ? 'not used' : others.length ? `shared: ${others.join(', ')}` : slider.constant || slider.detail !== slider.label ? slider.detail : '';
	box.appendChild(el('span', 'detail', detail));
	if (slider.unused) box.title = `${slider.constant ?? slider.label}: no chain uses it, so it changes nothing. Use it in a chain, or take it out of the code`;
	else if (others.length) box.title += `\nThe same slider as on ${others.join(', ')}: they move together, and a knob maps both. Give each its own slider to set them apart.`;
	const output = box.appendChild(el('output', 'value', String(slider.value)));
	output.dataset.slider = String(slider.index);
	// MIDI learn for this slider, as the knob button left of its line in the code. The host
	// puts `.knob(cc)` on the slider call wherever it is written, a constant included.
	const knob = box.appendChild(el('button', `knob${slider.from === learningFrom ? ' learning' : slider.knob === undefined ? '' : ' on'}`));
	knob.dataset.from = String(slider.from);
	knob.innerHTML = '<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8.5" r="5.5" fill="var(--knob-fill)" stroke="currentColor" stroke-width="1.5"/><path d="M8 8.5 5 5" stroke="var(--knob-mark)" stroke-width="1.5" stroke-linecap="round"/></svg>';
	if (slider.knob !== undefined) knob.appendChild(el('span', 'cc', String(slider.knob)));
	knob.title = slider.knob === undefined ? 'Click, then turn a knob on your MIDI controller: it moves this fader' : `Knob on CC ${slider.knob}. Click to take it off`;
	knob.addEventListener('click', () => post({ type: 'knob', index: slider.index }));
	// Right-click: Modulate (LFO)... The drawer writes the LFO in place of the slider, where this part uses it.
	box.addEventListener('contextmenu', (event) => {
		event.preventDefault();
		const part = chain === undefined ? undefined : model?.chains[chain];
		showMenu(event.clientX, event.clientY, [
			{
				label: 'Modulate (LFO)...',
				run: () =>
					openLfo(
						{ title: `${slider.label}${part ? ` of ${part.name}` : ''}`, initial: { shape: 'sine', period: 4, min: slider.min, max: slider.max }, slider: slider.index, chain },
						{ left: event.clientX, bottom: event.clientY },
						() => clock,
					),
			},
		]);
	});
	input.addEventListener('pointerdown', () => (dragging = true));
	input.addEventListener('input', () => {
		const num = Number(input.value);
		const value = formatValue(num, slider);
		updateSubFaderVisual(input, slider, num);
		// A slider used by two chains has a fader in each strip. They are one slider.
		for (const other of strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
			if (other !== input) {
				other.value = input.value;
				updateSubFaderVisual(other, slider, num);
			}
		}
		for (const out of strips.querySelectorAll(`output[data-slider="${slider.index}"]`)) out.textContent = value;
		post({ type: 'slider', index: slider.index, value });
	});
	return box;
}


/** A jack: the socket of doc/jack.svg, with a plug in it when a cable ends there. */
function jack(plugged: boolean, title: string): Element {
	const wrap = el('span', `jack${plugged ? ' plugged' : ''}`);
	wrap.title = title;
	wrap.innerHTML = `<svg viewBox="-12 -12 24 24" width="24" height="24"><use href="#jack-socket"/>${plugged ? '<use href="#jack-plug"/>' : ''}</svg>`;
	return wrap;
}

function report(): void {
	requestAnimationFrame(() =>
		post({
			type: 'state',
			// The chains' strips: the master strip is not one of them.
			strips: [...strips.querySelectorAll<HTMLElement>('.strip:not(.master):not(.device):not(.member)')].map((strip) => ({
				name: strip.querySelector('.name')?.textContent ?? '',
				unfolded: strip.classList.contains('open'),
				faders: strip.querySelectorAll('.fader').length,
			})),
			cables: cables.count(),
			view,
			devices: [...strips.querySelectorAll<HTMLElement>('.strip.device')].map((strip) => ({ key: strip.dataset.device ?? '', cables: drawnMidi.filter((c) => c.to === deviceJacks.get(strip.dataset.device ?? '')).length })),
			midiCables: drawnMidi.length,
			midiNote: !!strips.querySelector('.midi-note'),
			lfos: strips.querySelectorAll('.lfo-chip').length,
			groups: [...strips.querySelectorAll<HTMLElement>(':scope > .group')].map((box) => ({
				name: box.dataset.group ?? '',
				open: box.classList.contains('open'),
				members: [...box.querySelectorAll<HTMLElement>('.strip.member')].map((strip) => ({
					name: strip.querySelector('.name')?.textContent ?? '',
					muted: strip.classList.contains('muted'),
					mutable: !strip.querySelector<HTMLButtonElement>('.badge.m')?.disabled,
					open: strip.classList.contains('open'),
					faders: strip.querySelectorAll('.fader').length,
					cables: drawnCables.filter((c) => c.to === memberJacks.get(Number(strip.dataset.member))).length,
				})),
			})),
			...macroBar.counts(),
			cableColors: [...cables.svg.querySelectorAll<SVGPathElement>('.cable.sidechain path.cable-wire')].map((path) => getComputedStyle(path).stroke),
			scrolls: strips.scrollHeight > strips.clientHeight + 1,
			fits: (() => {
				const area = strips.getBoundingClientRect();
				return [...strips.querySelectorAll<HTMLElement>('.strip')].every((strip) => {
					const foot = strip.querySelector('footer') ?? strip;
					return foot.getBoundingClientRect().bottom <= area.bottom + 0.5 && strip.scrollHeight <= strip.clientHeight + 1;
				});
			})(),
		}),
	);
}

/** The drawing of doc/jack.svg as symbols, once per page. Gradients are gray tones that work on dark and light themes. */
function jackSymbols(): string {
	return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="jack-bezel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9aa0a8"/><stop offset="0.5" stop-color="#5c6168"/><stop offset="1" stop-color="#2a2d31"/></linearGradient>
<linearGradient id="jack-bevel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#25282c"/><stop offset="1" stop-color="#7d838b"/></linearGradient>
<radialGradient id="jack-hole" cx="0.62" cy="0.62" r="0.7"><stop offset="0" stop-color="#000"/><stop offset="0.55" stop-color="#050506"/><stop offset="0.85" stop-color="#1b1d20"/><stop offset="1" stop-color="#3a3e44"/></radialGradient>
<radialGradient id="jack-shadow" cx="0.5" cy="0.5" r="0.5"><stop offset="0.7" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="jack-shine" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
<g id="jack-socket"><circle r="11.5" fill="url(#jack-shadow)" transform="translate(1 1.2)"/><circle r="10" fill="url(#jack-bezel)"/><circle r="7.6" fill="url(#jack-bevel)"/><circle r="5.6" fill="url(#jack-hole)"/><circle r="5.6" fill="none" stroke="#000" stroke-opacity="0.6" stroke-width="0.6"/><path d="M -6.6 -3.2 A 7.4 7.4 0 0 1 -1.8 -7.2" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="0.8" stroke-linecap="round"/></g>
<g id="jack-plug"><circle r="7.2" fill="currentColor"/><circle r="7.2" fill="url(#jack-shine)"/><circle r="4.6" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="0.7"/><circle r="2.4" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="0.7"/></g>
</defs></svg>`;
}

// ---- level meters -----------------------------------------------------------------------
//
// As Live's: two bars, left and right, on a scale from 0 down to 60 dB, behind the gain fader, and above them the
// highest peak so far ("-Inf" before any sound, orange above 0 dB, where it clips at the speakers). A click on it
// starts the peak again. The engine sends each chain's peak of the last 50 ms in dBFS with the levels
// (`ScopeFrame.peak`, see "Level meters" in doc/ARCHITECTURE.md); `@master` is the whole mix.

const METER_FLOOR = -60;
/** Space above 0 dB and below -60 dB in the well, in CSS pixels: where the fader's thumb can still reach. */
const METER_PAD = 7;
/** The width of the fader's lane at the left of the meter, in CSS pixels. Matches `.meter-well input` in mixer.css. */
const METER_LANE = 13;
/** How fast a bar falls when the sound stops, in dB a second, about as Live's. */
const METER_FALL = 24;
/**
 * How long the peak number holds its highest value before it follows the level down. Live's holds until a click; the
 * maintainer pulled a gain fader down and read the held number as a meter that did not follow (2026-11-22). A clip
 * (above 0 dB) still stays orange until a click, so it is not missed.
 */
const PEAK_HOLD_MS = 3000;
const meterStates = new Map<
	string,
	{ left: number; right: number; holdL: number; holdR: number; holdLAt: number; holdRAt: number; hold: number; holdAt: number; clipped: boolean; at: number }
>();

function meterState(key: string) {
	let state = meterStates.get(key);
	if (!state)
		meterStates.set(
			key,
			(state = { left: -Infinity, right: -Infinity, holdL: -Infinity, holdR: -Infinity, holdLAt: 0, holdRAt: 0, hold: -Infinity, holdAt: 0, clipped: false, at: 0 }),
		);
	return state;
}

function feedMeters(frames: ScopeFrame[]): void {
	const now = performance.now();
	for (const frame of frames) {
		if (!frame.peak) continue;
		const key = frame.chain === '@master' ? 'master' : String(chainOf(frame.chain));
		if (key === '-1') continue;
		const state = meterState(key);
		const fall = state.at ? (METER_FALL * (now - state.at)) / 1000 : Infinity;
		const [l, r] = frame.peak.map((v) => (v === null ? -Infinity : v));
		state.left = Math.max(l, state.left - fall);
		state.right = Math.max(r, state.right - fall);
		if (l >= state.holdL || now - state.holdLAt > PEAK_HOLD_MS) {
			state.holdL = l;
			state.holdLAt = now;
		}
		if (r >= state.holdR || now - state.holdRAt > PEAK_HOLD_MS) {
			state.holdR = r;
			state.holdRAt = now;
		}
		const peak = Math.max(l, r);
		if (peak >= state.hold || now - state.holdAt > PEAK_HOLD_MS) {
			state.hold = peak;
			state.holdAt = now;
		}
		if (peak > 0) state.clipped = true;
		state.at = now;
	}
	drawMeters();
}

/** Turns a fader box into a metered one: the meter in a well behind the fader, the peak above. */
function addMeter(box: HTMLElement, key: string): void {
	box.classList.add('metered');
	const input = box.querySelector('input');
	const well = el('div', 'meter-well');
	const canvas = well.appendChild(el('canvas', 'meter'));
	canvas.dataset.meter = key;
	well.appendChild(meterScale());
	meterResize.observe(well);
	if (input) {
		input.replaceWith(well);
		well.appendChild(input);
	} else box.appendChild(well);
	const top = box.querySelector(':scope > .top');
	if (top) top.replaceWith(peakHold(key));
	else box.insertBefore(peakHold(key), well);
	requestAnimationFrame(drawMeters);
}

/** The rows under the track of a fader that has no slider (a meter alone), so it lines up with the others. */
function blankRows(box: HTMLElement): void {
	for (const name of ['label', 'detail', 'value']) box.appendChild(el('span', `${name} blank`));
	box.appendChild(el('span', 'knob blank'));
}

function peakHold(key: string): HTMLElement {
	const hold = el('button', 'peakhold', '-Inf');
	hold.dataset.meter = key;
	hold.title = 'Peak: the highest level of the last 3 seconds, in dB below full scale. Orange: it went above 0 and clipped. Click to clear';
	hold.addEventListener('click', () => {
		const state = meterState(key);
		state.hold = state.holdL = state.holdR = -Infinity;
		state.clipped = false;
		drawMeters();
	});
	return hold;
}

/** The whole mix, as Live's Master track: its meter and peak, no fader. */
/**
 * The Master strip, first and always there (the maintainer, 2026-11-22): the whole mix as
 * Live's Master track, its meter and peak. The global sliders (in setcps(), or used by no
 * chain) are its inner sliders, folded and unfolded as a chain's own. Dim when no song is
 * shown.
 */
const MASTER = '@master';
function masterStrip(m: MixerModel | undefined): HTMLElement {
	const globals = m?.global ?? [];
	const open = unfolded.has(MASTER) && globals.length > 0;
	const strip = el('section', `strip master${open ? ' open' : ''}${m ? '' : ' disabled'}`);
	strip.appendChild(el('span', 'color-bar'));
	const head = strip.appendChild(el('header'));
	const fold = head.appendChild(el('button', 'fold', open ? '\u25be' : '\u25b8'));
	fold.disabled = !globals.length;
	fold.title = !globals.length ? 'No global sliders: none in setcps() and none unused' : open ? 'Fold: only the meter' : `Unfold: the ${globals.length} global sliders (in setcps(), or used by no chain)`;
	fold.addEventListener('click', () => {
		if (open) unfolded.delete(MASTER);
		else unfolded.add(MASTER);
		keep();
		draw();
	});
	head.appendChild(el('span', 'name', 'Master')).title = 'The whole mix, as it goes to the speakers';
	const faders = strip.appendChild(el('div', 'body')).appendChild(el('div', 'faders'));
	const box = faders.appendChild(el('div', 'fader'));
	addMeter(box, 'master');
	box.appendChild(el('span', 'label', 'out'));
	for (const name of ['detail', 'value']) box.appendChild(el('span', `${name} blank`));
	box.appendChild(el('span', 'knob blank'));
	if (open) for (const index of globals) faders.appendChild(fader(m!.sliders[index]));
	strip.appendChild(el('footer'));
	return strip;
}

function drawMeters(): void {
	for (const canvas of strips.querySelectorAll<HTMLCanvasElement>('canvas.meter')) drawMeter(canvas, meterState(canvas.dataset.meter!));
	for (const hold of strips.querySelectorAll<HTMLElement>('.peakhold')) {
		const state = meterState(hold.dataset.meter!);
		hold.textContent = Number.isFinite(state.hold) ? state.hold.toFixed(2) : '-Inf';
		hold.classList.toggle('over', state.clipped);
	}
}

function drawMeter(
	canvas: HTMLCanvasElement,
	state: { left: number; right: number; holdL: number; holdR: number; clipped: boolean },
): void {
	if (!canvas.isConnected) return;
	const dpr = devicePixelRatio;
	const width = (canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr)));
	const height = (canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr)));
	const g = canvas.getContext('2d')!;
	g.clearRect(0, 0, width, height);
	const style = getComputedStyle(canvas);
	const isMaster = canvas.dataset.meter === 'master';
	const pad = METER_PAD * dpr;
	const clipCap = 3 * dpr;
	const top = pad + clipCap + dpr;
	const bottom = height - pad;
	const y = (db: number) => top + (Math.min(0, Math.max(METER_FLOOR, db)) / METER_FLOOR) * (bottom - top);
	const bar = (isMaster ? 7 : 5) * dpr;
	const gap = Math.max(1, Math.round(dpr));
	const x0 = METER_LANE * dpr;
	const gradient = g.createLinearGradient(0, bottom, 0, top);
	gradient.addColorStop(0, '#3fb950');
	gradient.addColorStop(0.74, '#3fb950');
	gradient.addColorStop(0.89, '#e5a00d');
	gradient.addColorStop(1, '#f14c4c');
	const channels: [number, number][] = [
		[state.left, state.holdL],
		[state.right, state.holdR],
	];
	channels.forEach(([db, holdDb], i) => {
		const x = x0 + i * (bar + gap);
		// Recessed clip LED cap at top of each stereo bar.
		g.fillStyle = state.clipped ? '#f14c4c' : 'rgba(0, 0, 0, .55)';
		g.fillRect(x, pad, bar, clipCap);
		// Recessed meter well.
		g.fillStyle = 'rgba(0, 0, 0, .48)';
		g.fillRect(x, top, bar, bottom - top);
		if (db > METER_FLOOR) {
			const levelY = y(db);
			g.fillStyle = db > 0 ? '#f14c4c' : gradient;
			g.fillRect(x, levelY, bar, bottom - levelY);
		}
		// Subtle 1px segmented LED gaps across the active bar.
		g.fillStyle = 'rgba(0, 0, 0, .38)';
		const segStep = Math.max(3, Math.round(4 * dpr));
		for (let sy = bottom - segStep; sy > top; sy -= segStep) {
			g.fillRect(x, Math.round(sy), bar, Math.max(1, Math.round(dpr)));
		}
		// Crisp 2px floating peak-hold tick inside each channel bar.
		if (holdDb > METER_FLOOR) {
			const hy = Math.max(top, Math.round(y(holdDb)));
			g.fillStyle = holdDb > 0 ? '#f14c4c' : holdDb > -6 ? '#e5a00d' : '#b7f5be';
			g.fillRect(x, hy, bar, Math.max(2, Math.round(2 * dpr)));
		}
	});
	// -6 dB and 0 dB guide hairlines across both bars.
	const totalBarsW = 2 * bar + gap;
	g.fillStyle = 'rgba(255, 255, 255, .28)';
	g.fillRect(x0, Math.round(y(0)), totalBarsW, Math.max(1, Math.round(dpr)));
	g.fillStyle = 'rgba(229, 160, 13, .35)';
	g.fillRect(x0, Math.round(y(-6)), totalBarsW, Math.max(1, Math.round(dpr)));

	g.fillStyle = style.color;
	const xs = x0 + totalBarsW + 2 * dpr;
	for (let db = 0; db >= METER_FLOOR; db -= 12) g.fillRect(xs, Math.round(y(db)), 3 * dpr, dpr);
}

/** The numbers of the meter's scale as text, at the heights of the ticks drawMeter draws. */
function meterScale(): HTMLElement {
	const scale = el('div', 'meter-scale');
	for (let db = 0; db >= METER_FLOOR; db -= 12) {
		const label = scale.appendChild(el('span', '', String(-db)));
		label.style.top = `calc(${METER_PAD}px + (100% - ${2 * METER_PAD}px) * ${db / METER_FLOOR})`;
	}
	return scale;
}

/** A meter whose well changes size (the panel grows, a strip unfolds) is drawn again at once. */
const meterResize = new ResizeObserver(() => drawMeters());

/**
 * A click on the fader's triangle, without moving it, calls `toggle`; a drag still moves the fader. A click elsewhere in
 * the lane moves the value there, as a range input does, so it is not a toggle either.
 */
function clickToToggle(input: HTMLInputElement, toggle: () => void, title: string): void {
	input.title = title;
	let start: { y: number; value: string } | undefined;
	input.addEventListener('pointerdown', (event) => (start = { y: event.clientY, value: input.value }));
	input.addEventListener('pointerup', (event) => {
		if (start && Math.abs(event.clientY - start.y) < 3 && input.value === start.value) toggle();
		start = undefined;
	});
}

/**
 * The dim second handle of a fader whose knob waits for pickup: it follows the knob and
 * changes nothing; when the knob reaches the slider's value it goes, and the real handle
 * moves from there (the maintainer, 2026-11-22). On a gain fader it is a dim triangle in
 * the meter's lane, on another fader a dim dot on its track.
 */
function drawGhost(from: number): void {
	const slider = model?.sliders.find((s) => s.from === from);
	if (!slider) return;
	const value = ghosts.get(from);
	for (const input of strips.querySelectorAll<HTMLInputElement>(`input[data-slider="${slider.index}"]`)) {
		const host = (input.closest('.meter-well') ?? input.closest('.sub-well') ?? input.closest('.fader')) as HTMLElement | null;
		if (!host) continue;
		let mark = host.querySelector<HTMLElement>(':scope > .ghost-thumb');
		if (value === undefined) {
			mark?.remove();
			continue;
		}
		if (!mark) {
			mark = host.appendChild(el('span', `ghost-thumb${input.closest('.meter-well') ? ' lane' : ''}`));
			mark.title = 'Your knob is here. It takes over the fader when it reaches the fader\'s value';
		}
		const span = slider.max - slider.min || 1;
		const share = Math.min(1, Math.max(0, (value - slider.min) / span));
		// The same travel as the range input's thumb: its top and its height, less the thumb.
		const thumb = 12;
		const top = input.offsetTop + (1 - share) * (input.offsetHeight - thumb);
		mark.style.top = `${top}px`;
		if (!mark.classList.contains('lane')) mark.style.left = `${input.offsetLeft + input.offsetWidth / 2 - thumb / 2}px`;
	}
}

// Last, after every constant of this file exists: the first draw reaches them (MASTER,
// meterResize). Called from the top, it threw and the page drew no strip at all (seen by
// the maintainer on 2026-11-22, once the Master strip was drawn before any song).
post({ type: 'ready' });
draw();
