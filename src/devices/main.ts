// The Devices view: one panel per firmware copy that plays, side by side as devices sit in a track of Live. Each panel
// shows the firmware's own display in a hardware bezel, its six soft keys, and its parameters as an SVG rotary arc
// knob grid with search and prefix auto-grouping. The firmware runs in the engine's AudioWorklet; this page
// only draws what comes and sends back what the hand does. See "Devices" in doc/ARCHITECTURE.md.
//
// One frame in flight per panel: the page answers each frame with `painted` once it is on the canvas, and
// only then does the worklet send the next. In a Codespace that keeps the delay at one frame instead of seconds.
import './devices.css';
import type { DeviceParam, DeviceRequest, FromDevices, PanelFold, ToDevices, ViewDevice } from '../shared/devices.ts';
import {
	filterDeviceParams,
	formatVpSnippet,
	type ParamGroupId,
	paramGroups,
} from '../shared/deviceParams.ts';
import { IdleBoxes } from './idleBoxes.ts';
import { RackStack } from './stack.ts';
import { el, vscodeApi } from '../ui/dom.ts';
import { createKnob, type Knob } from '../ui/knob.ts';
import { showMenu } from '../ui/menu.ts';
import { Sight } from '../ui/sight.ts';
import '../ui/callout.ts';

const vscode = vscodeApi<FromDevices>();
const post = (message: FromDevices) => vscode.postMessage(message);
const request = (engine: string, r: DeviceRequest) => post({ type: 'request', engine, ...r });

/** VIBE_SCREEN_W x VIBE_SCREEN_H of vibe.h. */
const W = 480;
const H = 320;
/** Ids of vibe.h: VIBE_EV_BUTTON with VB_F1..VB_F6 (0..5), VIBE_EV_ENCODER with VE_DATA (6). */
const BUTTON = 3;
const ENCODER = 4;
const VE_DATA = 6;
/** Above this parameter count, show the search bar and OSC/FLT/ENV/FX group pills. */
const GROUP_TOOLBAR_THRESHOLD = 8;


interface Saved {
	/** Panels folded to their knobs, by `<id>@<orbit>`: the same firmware on the same orbit stays folded in the next song or session. */
	folded: string[];
	/** Panels folded to a slice with their name, by `<id>@<orbit>`. */
	sliced?: string[];
	/** Rack cards folded to a slice, by `<part>/<card>`. */
	cardsFolded?: string[];
}
const saved = (vscode.getState() as Saved | undefined) ?? { folded: [] };
const folded = new Set(saved.folded);
const sliced = new Set(saved.sliced ?? []);
const cardsFolded = new Set(saved.cardsFolded ?? []);
const keep = () => vscode.setState({ folded: [...folded], sliced: [...sliced], cardsFolded: [...cardsFolded] } satisfies Saved);
/** Where a panel's fold arrow has it now. */
const foldOf = (key: string): PanelFold => (sliced.has(key) ? 'slice' : folded.has(key) ? 'knobs' : 'open');


/** A firmware parameter's knob. While the hand holds it, a frame's value does not pull it back (`control.held`). */
interface ParamKnob {
	param: DeviceParam;
	control: Knob;
}

interface Panel {
	device: ViewDevice;
	root: HTMLElement;
	canvas: HTMLCanvasElement;
	image: ImageData;
	led: HTMLElement;
	ledTimer?: ReturnType<typeof setTimeout>;
	knobs: Map<number, ParamKnob>;
	frames: number;
	drawing: boolean;
}

const app = document.getElementById('app')!;
const empty = app.appendChild(el('div', 'empty', 'No firmware plays. A song with s("vibefm1:<id>") shows its device here while it plays.'));
const row = app.appendChild(el('div', 'panels'));
// The Racks sit first in the row: each part's whole chain. A firmware is one device of it, so its panel goes inside the
// Rack of the part that plays it, in line with the part's other devices. A panel of a part that is not selected is not
// shown: a row of them beside the Racks lined up with nothing. Only when no Rack is shown do the panels stand in the row.
const rack = new RackStack(post, () => refresh(), {
	has: (key) => cardsFolded.has(key),
	toggle: (key) => {
		if (!cardsFolded.delete(key)) cardsFolded.add(key);
		keep();
	},
});
row.appendChild(rack.root);
const panels = new Map<string, Panel>();
/**
 * The firmware screens in the view's sight. A panel in a Rack low in the column is out of sight in a short panel, and
 * each of its frames (480 x 320 RGB565, about 300 KB) costs the engine, the host, the workbench and this page.
 */
const screens = new Sight(() => refresh());
/** Firmware parts with no copy running: a box each where the panel would be. */
const idle = new IdleBoxes();
const id = (d: { engine: string; key: string }) => `${d.engine}/${d.key}`;
let devices: ViewDevice[] = [];
/** How many Racks the host asked for: none, and the panels stand in the row. */
let racksShown = 0;
/** What this page is, from the host: a tab with one device (`only`), the devices in tabs (`out`). */
let page: { only?: string; out: string[] } = { out: [] };
/** The panel that fills the view, by `<engine>/<key>`. */
let maximized: string | undefined;

// ---- knob context menu -------------------------------------------------------------------

function openKnobMenu(event: MouseEvent, knob: ParamKnob, device: { engine: string; key: string }, onReset: () => void): void {
	const vp = formatVpSnippet(knob.param, knob.control.value);
	showMenu(event.clientX, event.clientY, [
		{ label: `Copy ${vp}`, run: () => post({ type: 'copyText', text: vp }) },
		// The code changes only through these two: a turned knob changes the sound only.
		// Insert slider writes `const <NAME> = slider(...)` above the part that plays this device and `.vp("<id>", <NAME>)` on it.
		{ label: 'Insert slider', run: () => post({ type: 'insertSlider', engine: device.engine, key: device.key, index: knob.param.index, value: knob.control.value }) },
		'separator',
		{ label: `Reset to default (${format(knob.param, knob.param.def)})`, run: onReset },
	]);
}

/** A knob of a firmware parameter. Each step of a turn goes to the firmware at once; the code does not change. */
function buildKnob(device: ViewDevice, param: DeviceParam): ParamKnob {
	const lo = Math.min(param.min, param.max);
	const hi = Math.max(param.min, param.max);
	const send = (value: number) => request(device.engine, { action: 'param', key: device.key, index: param.index, value });
	const control = createKnob({
		label: param.name || param.id,
		title: `${param.name || param.id} (${param.id}) - Drag vertically, Shift+drag for fine, double-click to reset, right-click for code`,
		min: param.min,
		max: param.max,
		...(param.steps > 1 && hi > lo ? { step: (hi - lo) / (param.steps - 1) } : {}),
		value: param.def,
		def: param.def,
		format: (value) => format(param, value),
		onInput: send,
		onMenu: (event) =>
			openKnobMenu(event, knob, device, () => {
				control.set(param.def);
				send(param.def);
			}),
	});
	const knob: ParamKnob = { param, control };
	// The label is cut to its cell: the whole name and the id are in its tooltip.
	control.root.querySelector('.pname')?.setAttribute('title', `${param.name || param.id} (${param.id})`);
	return knob;
}

// ---- messages & panel lifecycle ---------------------------------------------------------

window.addEventListener('message', (event: MessageEvent<ToDevices>) => {
	const message = event.data;
	if (message.type === 'devices') {
		devices = message.devices;
		idle.set(message.idle ?? []);
		show();
	} else if (message.type === 'page') {
		page = message;
		app.classList.toggle('tab', !!page.only);
		show();
	} else if (message.type === 'frame') paint(message);
	else if (message.type === 'racks') {
		racksShown = page.only ? 0 : message.racks.length + (message.bodies?.length ?? 0) + (message.shared ? 1 : 0);
		if (page.only) rack.set([]);
		else rack.set(message.racks, message.shared, message.bodies);
		empty.hidden = racksShown > 0 || devices.length > 0;
	} else if (message.type === 'shareForm') rack.shareForm(message.chain, message.form, message.card);
	else if (message.type === 'shareResult') rack.shareResult(message.refused);
	else if (message.type === 'rackMapMode') rack.setMapping(message.on);
	else if (message.type === 'rackPads') rack.setPads(message.chain);
	else if (message.type === 'spectrum') rack.spectrum(message.chain, message.bins, message.wave);
	else if (message.type === 'hits') rack.hits(message.chain, message.hits);
	else if (message.type === 'clock') rack.clock(message.cycle, message.cps);
	else if (message.type === 'animations') rack.setAnimated(message.on);
	else if (message.type === 'lens') rack.lens(message.chain, message.cards, !!message.waiting);
	else if (message.type === 'rackLive') rack.live(message.slider, message.value);
});

// A hidden view stops the drawing; shown again, the open panels ask for frames again.
document.addEventListener('visibilitychange', () => {
	refresh();
	rack.visibility();
});

/**
 * A panel's screen draws while it can be seen: open (not its knobs only, not a slice), not in a tab, the page shown, in
 * the view's sight (not scrolled away), and not behind a maximized one.
 */
function visible(panel: Panel): boolean {
	const key = id(panel.device);
	if (document.hidden) return false;
	if (page.only) return page.only === key;
	if (!panel.root.isConnected || panel.root.closest('.panel.rack.folded') || !screens.has(panel.canvas)) return false;
	if (page.out.includes(key) || foldOf(panel.device.key) !== 'open') return false;
	return !maximized || maximized === key;
}

/**
 * Each panel goes in the Rack of the part that plays it while that Rack is drawn. A panel whose part has no Rack shown
 * is taken out of the page, unless no Rack is shown at all: then it stands in the row. A maximized panel stays in the
 * row, which is what fills the view. The node moves or waits; it is not built again.
 */
function place(): void {
	for (const [key, panel] of panels) {
		const { song, chain } = panel.device;
		const inRack = !page.only && maximized !== key && chain !== undefined ? rack.slot(song, chain) : undefined;
		const host = inRack ?? (page.only || maximized === key || !racksShown ? row : undefined);
		if (!host) panel.root.remove();
		else if (panel.root.parentElement !== host) host.appendChild(panel.root);
	}
	const inRow = !page.only && !maximized && !racksShown;
	idle.place((song, chain) => (page.only ? undefined : rack.slot(song, chain)), inRow ? row : undefined);
}

function refresh(): void {
	place();
	for (const [key, panel] of panels) {
		panel.root.classList.toggle('folded', !page.only && foldOf(panel.device.key) === 'knobs');
		panel.root.classList.toggle('sliced', !page.only && foldOf(panel.device.key) === 'slice');
		panel.root.classList.toggle('out', !page.only && page.out.includes(key));
		panel.root.classList.toggle('max', maximized === key);
		setDrawing(panel, visible(panel));
	}
	app.classList.toggle('maximized', !!maximized);
	report();
}

function show(): void {
	const list = page.only ? devices.filter((d) => id(d) === page.only) : devices;
	const wanted = new Set(list.map(id));
	for (const [key, panel] of panels) {
		if (wanted.has(key)) continue;
		clearTimeout(panel.ledTimer);
		screens.forget(panel.canvas);
		panel.root.remove();
		panels.delete(key);
		if (maximized === key) maximized = undefined;
	}
	for (const device of list) {
		const key = id(device);
		const known = panels.get(key);
		if (known && sameParams(known.device.params, device.params)) {
			known.device = device;
			syncHeader(known.root, device);
			continue;
		}
		if (known) {
			screens.forget(known.canvas);
			known.root.remove();
		}
		panels.set(key, build(device));
	}
	empty.hidden = list.length > 0 || rack.shown();
	refresh();
}

function sameParams(a: DeviceParam[], b: DeviceParam[]): boolean {
	return a.length === b.length && a.every((p, i) => p.id === b[i]?.id && p.min === b[i]?.min && p.max === b[i]?.max);
}

function setDrawing(panel: Panel, on: boolean): void {
	if (panel.drawing === on) return;
	panel.drawing = on;
	request(panel.device.engine, { action: 'draw', key: panel.device.key, on });
}

function pulseLed(panel: Panel): void {
	panel.led.classList.add('active');
	clearTimeout(panel.ledTimer);
	panel.ledTimer = setTimeout(() => panel.led.classList.remove('active'), 220);
}

/** The header of a panel: fold, owning chain swatch, name, where, and maximize and take out on the right. */
function header(root: HTMLElement, name: string, where: string, color: string | undefined, actions: { fold(): void; max(): void; out(): void }): HTMLElement {
	const head = root.appendChild(el('header'));
	const fold = head.appendChild(el('button', 'fold'));
	fold.title = 'Fold or unfold';
	fold.addEventListener('click', actions.fold);
	// The swatch is always there and hidden without a color, so a color that comes later shows.
	const swatch = head.appendChild(el('span', 'swatch'));
	swatch.hidden = !color;
	if (color) root.style.setProperty('--track-color', color);
	head.appendChild(el('span', 'name', name));
	head.appendChild(el('span', 'where', where));
	head.appendChild(el('span', 'gap'));
	const led = head.appendChild(el('span', 'activity-led'));
	led.title = 'Device active';
	head.appendChild(el('span', 'note', 'in a tab, unfold to bring it back'));
	const max = head.appendChild(el('button', 'max-button', '\u2922'));
	max.title = 'Fill the view, or back';
	max.addEventListener('click', actions.max);
	const out = head.appendChild(el('button', 'out-button', '\u2197'));
	out.title = 'Take out into an editor tab';
	out.addEventListener('click', actions.out);
	return led;
}

function whereOf(device: ViewDevice): string {
	return [device.chainName, `orbit ${device.orbit}`, device.song].filter(Boolean).join(' - ');
}

/**
 * A device sent again with the same parameters keeps its panel; its chain may have a new
 * name or color meanwhile (a renamed label, a `// @color`), and the header follows.
 */
function syncHeader(root: HTMLElement, device: ViewDevice): void {
	if (device.color) root.style.setProperty('--track-color', device.color);
	else root.style.removeProperty('--track-color');
	const swatch = root.querySelector<HTMLElement>(':scope > header > .swatch');
	if (swatch) swatch.hidden = !device.color;
	const where = root.querySelector(':scope > header > .where');
	if (where) where.textContent = whereOf(device);
	root.title = `${device.id} on orbit ${device.orbit}, played by ${device.song}`;
}

function build(device: ViewDevice): Panel {
	const key = id(device);
	const root = el('section', 'panel');
	root.title = `${device.id} on orbit ${device.orbit}, played by ${device.song}`;
	const led = header(root, device.id.toUpperCase(), whereOf(device), device.color, {
		fold: () => {
			// The arrow goes open -> knobs only -> slice -> open.
			if (page.out.includes(key)) page = { ...page, out: page.out.filter((k) => k !== key) };
			else if (folded.delete(device.key)) sliced.add(device.key);
			else if (!sliced.delete(device.key)) folded.add(device.key);
			keep();
			refresh();
		},
		max: () => {
			maximized = maximized === key ? undefined : key;
			refresh();
		},
		out: () => post({ type: 'takeOut', engine: device.engine, key: device.key }),
	});
	const body = root.appendChild(el('div', 'body'));
	const { canvas, image } = buildScreen(device, body, led);
	screens.watch(canvas);
	const knobs = device.params.length ? buildParams(device, body.appendChild(el('div', 'params-pane'))) : new Map<number, ParamKnob>();
	return { device, root, canvas, image, led, knobs, frames: 0, drawing: false };
}

/** The firmware's display in a hardware bezel, and the F1 to F6 soft keys under it. */
function buildScreen(device: ViewDevice, body: HTMLElement, led: HTMLElement): { canvas: HTMLCanvasElement; image: ImageData } {
	const screen = body.appendChild(el('div', 'screen'));
	const canvas = screen.appendChild(el('div', 'bezel')).appendChild(el('canvas'));
	canvas.width = W;
	canvas.height = H;
	canvas.title = "The firmware's display. Scroll wheel turns its DATA encoder.";
	const context = canvas.getContext('2d');
	if (!context) throw new Error('no 2d context for the firmware screen');
	const keys = screen.appendChild(el('div', 'keys'));
	for (let i = 0; i < 6; i++) {
		const button = keys.appendChild(el('button', 'key', `F${i + 1}`));
		const press = (down: 0 | 1) => request(device.engine, { action: 'control', key: device.key, event: BUTTON, id: i, down, value: 0 });
		button.addEventListener('pointerdown', (e) => {
			button.setPointerCapture(e.pointerId);
			button.classList.add('pressed');
			led.classList.add('active');
			press(1);
		});
		const up = () => {
			button.classList.remove('pressed');
			press(0);
		};
		button.addEventListener('pointerup', up);
		button.addEventListener('pointercancel', up);
	}
	canvas.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			request(device.engine, { action: 'control', key: device.key, event: ENCODER, id: VE_DATA, down: 0, value: e.deltaY < 0 ? 1 : -1 });
		},
		{ passive: false },
	);
	return { canvas, image: context.createImageData(W, H) };
}

/** A knob per parameter, with a search and group pills above them when there are many. */
function buildParams(device: ViewDevice, pane: HTMLElement): Map<number, ParamKnob> {
	const knobs = new Map<number, ParamKnob>(device.params.map((param) => [param.index, buildKnob(device, param)]));
	const grid = el('div', 'params');
	const emptyFilter = el('div', 'params-empty', 'No parameters match.');
	emptyFilter.hidden = true;
	const filter = { group: 'ALL' as ParamGroupId | 'ALL', query: '' };
	const apply = () => {
		const shown = new Set(filterDeviceParams(device.params, filter.group, filter.query).map((p) => p.index));
		for (const [index, knob] of knobs) knob.control.root.hidden = !shown.has(index);
		emptyFilter.hidden = shown.size > 0;
	};
	if (device.params.length > GROUP_TOOLBAR_THRESHOLD) paramsToolbar(device, pane.appendChild(el('div', 'params-toolbar')), filter, apply);
	pane.appendChild(grid);
	for (const knob of knobs.values()) grid.appendChild(knob.control.root);
	grid.appendChild(emptyFilter);
	return knobs;
}

/** The search field and the group pills of a firmware with many parameters. */
function paramsToolbar(device: ViewDevice, toolbar: HTMLElement, filter: { group: ParamGroupId | 'ALL'; query: string }, apply: () => void): void {
	const searchRow = toolbar.appendChild(el('div', 'params-search'));
	const searchInput = searchRow.appendChild(el('input'));
	searchInput.placeholder = `Search ${device.params.length} params...`;
	searchInput.spellcheck = false;
	const clearBtn = searchRow.appendChild(el('button', 'params-clear', '\u00d7'));
	clearBtn.title = 'Clear filter';
	clearBtn.hidden = true;
	const setQuery = (query: string) => {
		filter.query = query;
		searchInput.value = query;
		clearBtn.hidden = !query;
		apply();
	};
	clearBtn.addEventListener('click', () => setQuery(''));
	searchInput.addEventListener('input', () => setQuery(searchInput.value));
	const groups = paramGroups(device.params);
	if (groups.length < 2) return;
	const tabs = toolbar.appendChild(el('div', 'param-groups'));
	const pills: { group: ParamGroupId | 'ALL'; node: HTMLButtonElement }[] = [];
	const addPill = (group: ParamGroupId | 'ALL', label: string) => {
		const node = tabs.appendChild(el('button', `pg-pill${group === 'ALL' ? ' on' : ''}`, label));
		node.addEventListener('click', () => {
			filter.group = group;
			for (const pill of pills) pill.node.classList.toggle('on', pill.group === group);
			apply();
		});
		pills.push({ group, node });
	};
	addPill('ALL', `All (${device.params.length})`);
	for (const g of groups) addPill(g.id, `${g.id} ${g.count}`);
}

function format(param: DeviceParam, v: number): string {
	const n = param.steps > 1 || Math.abs(v) >= 100 ? Math.round(v).toString() : v.toFixed(2);
	return param.unit ? `${n} ${param.unit}` : n;
}

/** RGB565 to the canvas, then `painted` so the next frame may come. */
function paint(message: Extract<ToDevices, { type: 'frame' }>): void {
	const panel = panels.get(id(message));
	if (!panel) return;
	const px = new Uint16Array(message.px.buffer, message.px.byteOffset, message.px.byteLength >> 1);
	const rgba = new Uint32Array(panel.image.data.buffer);
	for (let i = 0; i < px.length && i < rgba.length; i++) {
		const v = px[i] ?? 0;
		const r = (((v >> 11) & 31) * 255) / 31;
		const gr = (((v >> 5) & 63) * 255) / 63;
		const b = ((v & 31) * 255) / 31;
		rgba[i] = 0xff000000 | (b << 16) | (gr << 8) | r;
	}
	panel.canvas.getContext('2d')!.putImageData(panel.image, 0, 0);
	for (const [index, knob] of panel.knobs) {
		const v = message.values[index];
		if (v === undefined || Number.isNaN(v)) continue;
		if (Math.abs(v - knob.control.value) > 1e-6) knob.control.set(v);
	}
	panel.frames++;
	pulseLed(panel);
	if (panel.drawing) request(message.engine, { action: 'painted', key: message.key });
	if (panel.frames === 1 || panel.frames % 60 === 0) report();
}

function report(): void {
	post({
		type: 'state',
		panels: [...panels.values()].map((p) => ({
			key: p.device.key,
			open: visible(p),
			fold: foldOf(p.device.key),
			frames: p.frames,
			where: `${p.root.closest('.panel.rack') ? 'rack: ' : ''}${p.root.querySelector(':scope > header > .where')?.textContent ?? ''}`,
			color: p.root.style.getPropertyValue('--track-color') || undefined,
		})),
		idle: idle.report(),
		...rack.state(),
	});
}

post({ type: 'ready' });
