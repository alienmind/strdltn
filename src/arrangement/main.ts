// strdltn::Arrangement: the song in front as a timeline (sections on a bar ruler, one lane per part, a clip where a part
// plays) or as a Session grid (parts by sections, a launch button per section). The host sends the parts, the sections
// and the clips the engine sampled; this page draws them and sends back seeks, launches and M / S clicks. See
// "Arrangement view" in doc/ARCHITECTURE.md.
//
// The timeline is one canvas (ruler, lanes, overview), redrawn on each animation frame while the song plays, from a
// second canvas that holds everything but the playhead. The headers and the Session grid are DOM, so they take focus
// and tooltips.
import './arrangement.css';
import {
	type ArrangementMode,
	type ArrangementTrack,
	clampScroll,
	clampZoom,
	fitZoom,
	type FromArrangement,
	type Lane,
	playsIn,
	rulerStep,
	sectionAt,
	songBars,
	songPosition,
	textOn,
	type ToArrangement,
	zoomAround,
} from '../shared/arrangement.ts';
import { type ArrangementSection, cycleToBarBeat } from '../shared/controls.ts';

declare function acquireVsCodeApi(): { postMessage(message: unknown): void; getState(): unknown; setState(state: unknown): void };
const vscode = acquireVsCodeApi();
const post = (message: FromArrangement) => vscode.postMessage(message);

/** Kept by the page for its next start: how far it is zoomed and whether it follows the playhead. */
interface Saved {
	zoom?: number;
	follow: boolean;
}
const saved: Saved = { follow: true, ...((vscode.getState() as Saved | undefined) ?? {}) };
const keep = () => vscode.setState({ zoom, follow } satisfies Saved);

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};

// Heights of the parts of the timeline, in CSS pixels.
const NUMBERS = 20;
const SECTIONS = 16;
const RULER = NUMBERS + SECTIONS;
const OVERVIEW = 14;
const LANE = 40;
const TITLE = 12;

// ---- state ---------------------------------------------------------------------------------------------------------

let mode: ArrangementMode = 'arrangement';
let song: string | undefined;
let tracks: ArrangementTrack[] = [];
let sections: ArrangementSection[] = [];
let lanes: Lane[] = [];
let sampled = false;
let stale = false;
let playing = false;
let clock: { cycle: number; cps: number; at: number } | undefined;
let queued: { section: number; at: number } | undefined;
/** Pixels per bar, and the first pixel shown (horizontal) and the first lane pixel shown (vertical). */
let zoom = saved.zoom ?? 0;
let scrollX = 0;
let scrollY = 0;
let follow = saved.follow;
/** Zoomed by hand (or saved): a new song does not fit itself to the width then. */
let zoomedByHand = saved.zoom !== undefined;

/** The song's position in cycles now, from the last clock and its tempo. */
function now(): number | undefined {
	if (!playing || !clock) return undefined;
	return clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps;
}

// ---- toolbar -------------------------------------------------------------------------------------------------------

const app = document.getElementById('app')!;
const bar = app.appendChild(el('div', 'bar'));
const songName = bar.appendChild(el('span', 'song'));
const note = bar.appendChild(el('span', 'note'));
bar.appendChild(el('span', 'spacer'));
const readout = bar.appendChild(el('span', 'readout', ''));
readout.title = 'Bar and beat of the song while it plays';
const toolbar = bar.appendChild(el('div', 'toolbar'));
const tool = (parent: HTMLElement, text: string, title: string, onClick: () => void) => {
	const button = parent.appendChild(el('button', 'tool', text));
	button.title = title;
	button.addEventListener('click', onClick);
	return button;
};
const timelineTools = toolbar.appendChild(el('span', 'toolbar'));
const followButton = tool(timelineTools, 'Follow', 'Keep the playhead in sight while the song plays (F)', () => setFollow(!follow));
tool(timelineTools, '-', 'Zoom out (-, or Ctrl+wheel)', () => zoomBy(1 / 1.5));
tool(timelineTools, '+', 'Zoom in (+, or Ctrl+wheel)', () => zoomBy(1.5));
tool(timelineTools, 'Fit', 'Show the whole song (0)', () => fit(true));
const modes = toolbar.appendChild(el('span', 'segmented'));
const arrangementButton = tool(modes, 'Arrangement', 'The song as a timeline of its sections', () => setMode('arrangement', true));
const sessionButton = tool(modes, 'Session', 'Parts by sections: launch a section on the next bar', () => setMode('session', true));

function setFollow(on: boolean): void {
	follow = on;
	followButton.classList.toggle('on', on);
	keep();
	invalidate();
}
setFollow(follow);

// ---- arrangement mode: headers + canvas ----------------------------------------------------------------------------

const arrangement = app.appendChild(el('div', 'arrangement'));
arrangement.tabIndex = 0;
const heads = arrangement.appendChild(el('div', 'heads'));
const corner = heads.appendChild(el('div', 'corner', 'Bars'));
corner.style.height = `${RULER}px`;
const headList = heads.appendChild(el('div', 'head-list'));
const headInner = headList.appendChild(el('div', 'head-inner'));
const timeline = arrangement.appendChild(el('div', 'timeline'));
const canvas = timeline.appendChild(el('canvas'));
const ctx = canvas.getContext('2d')!;
/** Everything but the playhead, drawn again only when something changed. */
const layer = document.createElement('canvas');
const layerCtx = layer.getContext('2d')!;
const probes = app.appendChild(el('div', 'probes'));
const PROBES = ['bg', 'raised', 'fg', 'dim', 'bar', 'beat', 'shade', 'section', 'section-fg', 'play', 'warn', 'focus', 'border'] as const;
const probeElements = Object.fromEntries(PROBES.map((name) => [name, probes.appendChild(el('span', `probe-${name}`))])) as Record<(typeof PROBES)[number], HTMLElement>;
let colors = readColors();
/** The theme can change while the page is open: the colors are read again now and then. */
setInterval(() => {
	const next = readColors();
	if (JSON.stringify(next) !== JSON.stringify(colors)) {
		colors = next;
		invalidate();
	}
}, 2000);

function readColors(): Record<(typeof PROBES)[number], string> {
	return Object.fromEntries(PROBES.map((name) => [name, getComputedStyle(probeElements[name]).color])) as Record<(typeof PROBES)[number], string>;
}

const width = () => timeline.clientWidth;
const height = () => timeline.clientHeight;
const lanesHeight = () => Math.max(0, height() - RULER - OVERVIEW);
const totalBars = () => songBars(sections);

function fit(byHand = false): void {
	zoom = fitZoom(width() - 8, totalBars());
	scrollX = 0;
	if (byHand) zoomedByHand = false;
	keep();
	invalidate();
}

function zoomBy(factor: number, anchor = width() / 2): void {
	const next = clampZoom(zoom * factor);
	scrollX = clampScroll(zoomAround(scrollX, zoom, next, anchor), next, totalBars(), width());
	zoom = next;
	zoomedByHand = true;
	keep();
	invalidate();
}

function scrollBy(dx: number, dy: number): void {
	scrollX = clampScroll(scrollX + dx, zoom, totalBars(), width());
	const maxY = Math.max(0, tracks.length * LANE - lanesHeight());
	scrollY = Math.min(maxY, Math.max(0, scrollY + dy));
	invalidate();
}

timeline.addEventListener(
	'wheel',
	(event) => {
		event.preventDefault();
		const x = event.clientX - timeline.getBoundingClientRect().left;
		if (event.ctrlKey || event.metaKey) return zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15, x);
		if (event.shiftKey) return scrollBy(event.deltaY + event.deltaX, 0);
		scrollBy(event.deltaX, event.deltaY);
	},
	{ passive: false },
);

/** A click on the ruler plays from that bar; on a section, from its start. On the overview, scrolls there. */
let overviewDrag = false;
timeline.addEventListener('pointerdown', (event) => {
	const rect = timeline.getBoundingClientRect();
	const x = event.clientX - rect.left;
	const y = event.clientY - rect.top;
	if (y < NUMBERS) {
		const target = Math.max(0, Math.floor((x + scrollX) / zoom));
		if (target < totalBars()) post({ type: 'seek', cycle: target });
		return;
	}
	if (y < RULER) {
		const at = (x + scrollX) / zoom;
		const section = sections.find((s) => at >= s.start && at < s.start + s.cycles);
		if (section) post({ type: 'seek', cycle: section.start });
		return;
	}
	if (y >= height() - OVERVIEW) {
		overviewDrag = true;
		timeline.setPointerCapture(event.pointerId);
		overviewTo(x);
	}
});
timeline.addEventListener('pointermove', (event) => {
	if (overviewDrag) overviewTo(event.clientX - timeline.getBoundingClientRect().left);
});
timeline.addEventListener('pointerup', () => (overviewDrag = false));
timeline.addEventListener('dblclick', (event) => {
	const rect = timeline.getBoundingClientRect();
	const y = event.clientY - rect.top;
	if (y < RULER) return fit(true);
	if (y >= height() - OVERVIEW) return;
	// A double click on a clip opens its part's piano roll or step sequencer, from the clip's first bar.
	const index = Math.floor((y - RULER + scrollY) / LANE);
	const at = (event.clientX - rect.left + scrollX) / zoom;
	const clip = lanes[index]?.clips.find((c) => at >= c.start && at < c.start + c.bars);
	if (clip && tracks[index]) post({ type: 'openClip', chain: index, bar: clip.start });
});

function overviewTo(x: number): void {
	const bars = totalBars();
	if (!bars) return;
	const scale = width() / bars;
	const visible = width() / zoom;
	scrollX = clampScroll((x / scale - visible / 2) * zoom, zoom, bars, width());
	invalidate();
}

arrangement.addEventListener('keydown', (event) => {
	if (event.key === '+' || event.key === '=') zoomBy(1.5);
	else if (event.key === '-') zoomBy(1 / 1.5);
	else if (event.key === '0') fit(true);
	else if (event.key === 'f' || event.key === 'F') setFollow(!follow);
	else if (event.key === 'ArrowRight') scrollBy(zoom * 4, 0);
	else if (event.key === 'ArrowLeft') scrollBy(-zoom * 4, 0);
	else if (event.key === 'Home') scrollBy(-Infinity, 0);
	else return;
	event.preventDefault();
});

function drawHeads(): void {
	headInner.replaceChildren();
	tracks.forEach((track, index) => {
		const head = headInner.appendChild(el('div', `head${track.muted ? ' muted' : ''}`));
		head.style.height = `${LANE}px`;
		if (track.color) head.style.setProperty('--track-color', track.color);
		const name = head.appendChild(el('span', 'name', track.name || '(song)'));
		name.title = track.label || 'The song has no labels: its last expression plays';
		if (track.label) {
			const m = head.appendChild(el('button', `badge m${track.muted ? ' on' : ''}`, 'M'));
			m.title = 'Mute: the label gets a _';
			m.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'mute' }));
			const s = head.appendChild(el('button', `badge s${track.solo ? ' on' : ''}`, 'S'));
			s.title = 'Solo: the label gets an S';
			s.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'solo' }));
		}
	});
}

let layerDirty = true;
let frame = 0;
function invalidate(): void {
	layerDirty = true;
	schedule();
}
function schedule(): void {
	if (!frame) frame = requestAnimationFrame(paint);
}

/** Sizes a canvas to its box in device pixels. True when the size changed. */
function size(target: HTMLCanvasElement, w: number, h: number): boolean {
	const ratio = devicePixelRatio || 1;
	const pw = Math.max(1, Math.round(w * ratio));
	const ph = Math.max(1, Math.round(h * ratio));
	if (target.width === pw && target.height === ph) return false;
	target.width = pw;
	target.height = ph;
	return true;
}

function paint(): void {
	frame = 0;
	if (mode !== 'arrangement') return;
	const w = width();
	const h = height();
	if (!w || !h) return;
	if (!zoom) fit();
	const position = now();
	const at = position === undefined ? undefined : songPosition(position, sections);
	// Follow: when the playhead leaves the right part of the view, the view pages on so it is at a tenth from the left.
	if (follow && at !== undefined && zoom) {
		const x = at * zoom - scrollX;
		if (x > w * 0.9 || x < 0) {
			scrollX = clampScroll(at * zoom - w * 0.1, zoom, totalBars(), w);
			layerDirty = true;
		}
	}
	if (size(canvas, w, h)) layerDirty = true;
	if (layerDirty) {
		size(layer, w, h);
		drawLayer(w, h);
		layerDirty = false;
	}
	const ratio = devicePixelRatio || 1;
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.drawImage(layer, 0, 0);
	ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
	if (at !== undefined) drawPlayhead(at, w, h);
	headInner.style.transform = `translateY(${-scrollY}px)`;
	updateReadout(position);
	if (playing) schedule();
}

function drawLayer(w: number, h: number): void {
	const g = layerCtx;
	const ratio = devicePixelRatio || 1;
	g.setTransform(ratio, 0, 0, ratio, 0, 0);
	g.clearRect(0, 0, w, h);
	const bars = totalBars();
	const lanesTop = RULER;
	const lanesBottom = h - OVERVIEW;
	const x0 = (bar: number) => bar * zoom - scrollX;
	const first = Math.max(0, Math.floor(scrollX / zoom));
	const last = Math.min(bars, Math.ceil((scrollX + w) / zoom));
	const step = rulerStep(zoom);

	// Lanes background, the alternate shading of bar groups, and the grid.
	g.fillStyle = colors.bg;
	g.fillRect(0, lanesTop, w, lanesBottom - lanesTop);
	const group = zoom < 12 ? 4 : 1;
	g.fillStyle = colors.shade;
	for (let b = first - (first % group); b < last; b += group) if ((b / group) % 2 === 1) g.fillRect(x0(b), lanesTop, group * zoom, lanesBottom - lanesTop);
	if (zoom >= 24) {
		g.fillStyle = colors.beat;
		for (let b = first; b < last; b++) for (let beat = 1; beat < 4; beat++) g.fillRect(Math.round(x0(b + beat / 4)), lanesTop, 1, lanesBottom - lanesTop);
	}
	g.fillStyle = colors.bar;
	const lineEvery = zoom >= 6 ? 1 : 4;
	for (let b = first - (first % lineEvery); b <= last; b += lineEvery) g.fillRect(Math.round(x0(b)), lanesTop, 1, lanesBottom - lanesTop);

	// Lane separators and clips, clipped to the lane area.
	g.save();
	g.beginPath();
	g.rect(0, lanesTop, w, lanesBottom - lanesTop);
	g.clip();
	tracks.forEach((track, index) => {
		const top = lanesTop + index * LANE - scrollY;
		if (top > lanesBottom || top + LANE < lanesTop) return;
		g.fillStyle = colors.border;
		g.fillRect(0, top + LANE - 1, w, 1);
		const lane = lanes[index];
		if (!lane) return;
		g.globalAlpha = track.muted ? 0.42 : 1;
		for (const clip of lane.clips) {
			const x = x0(clip.start);
			const cw = clip.bars * zoom;
			if (x > w || x + cw < 0) continue;
			drawClip(g, track, lane, clip, x, top + 1, Math.max(1, cw - 1), LANE - 3);
		}
		g.globalAlpha = 1;
	});
	// A stronger line where each section starts.
	g.fillStyle = colors.dim;
	g.globalAlpha = 0.5;
	for (const section of sections) g.fillRect(Math.round(x0(section.start)), lanesTop, 1, lanesBottom - lanesTop);
	g.globalAlpha = 1;
	g.restore();

	// Ruler: bar numbers, then the sections as blocks with their names.
	g.fillStyle = colors.raised;
	g.fillRect(0, 0, w, RULER);
	g.fillStyle = colors.border;
	g.fillRect(0, RULER - 1, w, 1);
	g.font = `10px ${getComputedStyle(document.body).fontFamily}`;
	g.textBaseline = 'middle';
	for (let b = first - (first % step); b < last; b += step) {
		const x = Math.round(x0(b));
		g.fillStyle = colors.bar;
		g.fillRect(x, NUMBERS - 6, 1, 6);
		g.fillStyle = colors.dim;
		g.fillText(String(b + 1), x + 3, NUMBERS / 2);
	}
	sections.forEach((section) => {
		const x = x0(section.start) + 1;
		const sw = section.cycles * zoom - 2;
		if (x > w || x + sw < 0) return;
		g.fillStyle = colors.section;
		roundRect(g, x, NUMBERS, Math.max(1, sw), SECTIONS - 2, 3);
		g.fill();
		if (sw > 18) {
			g.save();
			g.beginPath();
			g.rect(x, NUMBERS, sw, SECTIONS);
			g.clip();
			g.fillStyle = colors['section-fg'];
			g.fillText(section.label, Math.max(x, 0) + 4, NUMBERS + (SECTIONS - 2) / 2);
			g.restore();
		}
	});

	// Overview: the whole song, one mark per clip and lane, the part in view outlined.
	const oy = h - OVERVIEW;
	g.fillStyle = colors.raised;
	g.fillRect(0, oy, w, OVERVIEW);
	if (bars) {
		const scale = w / bars;
		const rows = Math.max(1, tracks.length);
		const pitch = (OVERVIEW - 4) / rows;
		const rowH = Math.max(1, Math.min(2, pitch));
		tracks.forEach((track, index) => {
			g.fillStyle = track.color ?? colors.dim;
			for (const clip of lanes[index]?.clips ?? []) g.fillRect(clip.start * scale, oy + 2 + index * pitch, Math.max(1, clip.bars * scale), rowH);
		});
		g.strokeStyle = colors.focus;
		g.lineWidth = 1;
		g.strokeRect(Math.round((scrollX / zoom) * scale) + 0.5, oy + 0.5, Math.max(4, (w / zoom) * scale) - 1, OVERVIEW - 1);
	}
}

function drawClip(g: CanvasRenderingContext2D, track: ArrangementTrack, lane: Lane, clip: Lane['clips'][number], x: number, y: number, w: number, h: number): void {
	const color = track.color ?? colors.dim;
	g.save();
	roundRect(g, x, y, w, h, 3);
	g.clip();
	// The body: the track color at 22% over the lane.
	g.fillStyle = colors.bg;
	g.fillRect(x, y, w, h);
	g.globalAlpha *= 0.22;
	g.fillStyle = color;
	g.fillRect(x, y, w, h);
	g.globalAlpha /= 0.22;
	// The title strip, with the section's name.
	g.fillStyle = color;
	g.fillRect(x, y, w, TITLE);
	if (w > 24) {
		g.fillStyle = textOn(track.color);
		g.font = `600 10px ${getComputedStyle(document.body).fontFamily}`;
		g.textBaseline = 'middle';
		g.fillText(sections[clip.section]?.label ?? '', x + 4, y + TITLE / 2 + 0.5);
	}
	// The preview: notes by pitch for a pitched part, ticks for drums, and the hit density of each bar under them.
	const top = y + TITLE + 2;
	const bodyH = h - TITLE - 3;
	if (bodyH >= 6) {
		const prev = g.globalAlpha;
		g.globalAlpha = prev * 0.85;
		g.fillStyle = color;
		if (clip.pitched && lane.low !== undefined && lane.high !== undefined) {
			const range = Math.max(1, lane.high - lane.low);
			const noteW = Math.max(1.5, Math.min(6, zoom / 16));
			for (const n of clip.notes) g.fillRect(x + n.x * w, top + (1 - (n.p - lane.low) / range) * (bodyH - 2), noteW, 2);
		}
		if (clip.ticks.length && zoom >= 16) {
			for (const t of clip.ticks) g.fillRect(x + t * w, top + 2, 1.5, bodyH - 4);
		} else if (!clip.pitched) {
			const barW = clip.bars ? w / clip.bars : w;
			clip.density.forEach((d, i) => {
				const dh = Math.max(1, d * (bodyH - 2));
				g.fillRect(x + i * barW + 1, top + bodyH - dh, Math.max(1, barW - 2), dh);
			});
		}
		g.globalAlpha = prev;
	}
	g.restore();
}

function drawPlayhead(at: number, w: number, h: number): void {
	const x = Math.round(at * zoom - scrollX) + 0.5;
	if (x < 0 || x > w) return;
	ctx.fillStyle = colors.play;
	ctx.fillRect(x - 0.5, NUMBERS, 1, h - NUMBERS - OVERVIEW);
	ctx.beginPath();
	ctx.moveTo(x - 4, NUMBERS - 7);
	ctx.lineTo(x + 4, NUMBERS - 7);
	ctx.lineTo(x, NUMBERS);
	ctx.closePath();
	ctx.fill();
	const bars = totalBars();
	if (bars) ctx.fillRect((at / bars) * w, h - OVERVIEW, 1, OVERVIEW);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
	g.beginPath();
	if (typeof g.roundRect === 'function') g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
	else g.rect(x, y, w, h);
}

function updateReadout(position: number | undefined): void {
	if (position === undefined) {
		readout.textContent = '';
		return;
	}
	const { bar: b, beat } = cycleToBarBeat(songPosition(position, sections));
	const section = sections[sectionAt(sections, position)];
	readout.textContent = `${String(b).padStart(3, '0')}.${beat}${section ? `  ${section.label}` : ''}`;
}

new ResizeObserver(() => {
	if (!zoomedByHand) fit();
	invalidate();
}).observe(timeline);

// ---- session mode: DOM grid ----------------------------------------------------------------------------------------

const session = app.appendChild(el('div', 'session'));
session.tabIndex = -1;
const grid = session.appendChild(el('div', 'grid'));
let sceneButtons: HTMLButtonElement[] = [];
let slotCells: HTMLButtonElement[][] = [];
/** The scene playing and the one waiting, as last drawn, to update classes without building the grid again. */
let shownScene = -2;
let shownQueued: number | undefined = -2;

function launch(section: number): void {
	post({ type: 'launch', section });
}

function drawSession(): void {
	grid.replaceChildren();
	grid.style.gridTemplateColumns = `${tracks.map(() => 'var(--col)').join(' ')} var(--scenes)`;
	tracks.forEach((track) => {
		const title = grid.appendChild(el('div', `title${track.muted ? ' muted' : ''}`, track.name || '(song)'));
		title.title = track.label;
		if (track.color) title.style.setProperty('--track-color', track.color);
	});
	grid.appendChild(el('div', 'title scenes-title sticky-right', 'Scenes'));
	slotCells = [];
	sceneButtons = [];
	sections.forEach((section, row) => {
		const cells: HTMLButtonElement[] = [];
		tracks.forEach((track, column) => {
			const filled = playsIn(lanes[column], row);
			const slot = grid.appendChild(el('button', `slot${filled ? ' filled' : ''}${track.muted ? ' muted' : ''}`)) as HTMLButtonElement;
			if (track.color) {
				slot.style.setProperty('--track-color', track.color);
				slot.style.setProperty('--slot-text', textOn(track.color));
			}
			if (filled) {
				slot.appendChild(el('span', 'tri'));
				slot.appendChild(el('span', 'label', section.label));
				slot.title = `${track.name} plays in ${section.label}. Click: launch ${section.label} on the next bar`;
			} else slot.title = `${track.name} is silent in ${section.label}`;
			slot.addEventListener('click', () => launch(row));
			slot.addEventListener('keydown', (event) => moveFocus(event, row, column));
			cells.push(slot);
		});
		slotCells.push(cells);
		const scene = grid.appendChild(el('button', 'scene sticky-right')) as HTMLButtonElement;
		scene.appendChild(el('span', 'tri'));
		scene.appendChild(el('span', 'num', String(row + 1)));
		scene.appendChild(el('span', 'label', section.label));
		scene.appendChild(el('span', 'count'));
		scene.title = `Launch ${section.label} (${section.cycles} bars from bar ${section.start + 1}) on the next bar`;
		scene.addEventListener('click', () => launch(row));
		scene.addEventListener('keydown', (event) => moveFocus(event, row, tracks.length));
		sceneButtons.push(scene);
	});
	tracks.forEach((track, index) => {
		const status = grid.appendChild(el('div', 'status'));
		if (!track.label) return;
		const m = status.appendChild(el('button', `badge m${track.muted ? ' on' : ''}`, 'M'));
		m.title = 'Mute: the label gets a _';
		m.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'mute' }));
		const s = status.appendChild(el('button', `badge s${track.solo ? ' on' : ''}`, 'S'));
		s.title = 'Solo: the label gets an S';
		s.addEventListener('click', () => post({ type: 'toggle', chain: index, button: 'solo' }));
	});
	grid.appendChild(el('div', 'status sticky-right'));
	shownScene = -2;
	shownQueued = -2;
	tickSession();
}

/** Arrows move between slots and scene buttons, Enter launches (a button does that by itself). */
function moveFocus(event: KeyboardEvent, row: number, column: number): void {
	const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
	const move = moves[event.key];
	if (!move) return;
	event.preventDefault();
	const r = Math.min(sections.length - 1, Math.max(0, row + move[0]));
	const c = Math.min(tracks.length, Math.max(0, column + move[1]));
	(c === tracks.length ? sceneButtons[r] : slotCells[r]?.[c])?.focus();
}

/** The playing scene, the queued one with its countdown, and the progress of the playing slots. Each frame while playing. */
function tickSession(): void {
	if (mode !== 'session') return;
	const position = now();
	const scene = position === undefined ? -1 : sectionAt(sections, position);
	if (queued && position !== undefined && position > queued.at + 1) queued = undefined;
	if (scene !== shownScene || queued?.section !== shownQueued) {
		sceneButtons.forEach((button, row) => {
			button.classList.toggle('playing', row === scene);
			button.classList.toggle('queued', row === queued?.section);
			slotCells[row]?.forEach((slot) => {
				slot.classList.toggle('playing', row === scene && slot.classList.contains('filled'));
				slot.classList.toggle('queued', row === queued?.section && slot.classList.contains('filled'));
				if (row !== scene) slot.querySelector('.progress')?.remove();
			});
		});
		shownScene = scene;
		shownQueued = queued?.section;
	}
	if (position !== undefined && scene >= 0) {
		const section = sections[scene];
		const progress = Math.min(1, Math.max(0, (songPosition(position, sections) - section.start) / section.cycles));
		for (const slot of slotCells[scene] ?? []) {
			if (!slot.classList.contains('filled')) continue;
			const bar = (slot.querySelector('.progress') as HTMLElement | null) ?? slot.appendChild(el('span', 'progress'));
			bar.style.width = `${progress * 100}%`;
		}
	}
	sceneButtons.forEach((button, row) => {
		const count = button.querySelector('.count') as HTMLElement;
		// Bars and beats until the launch lands, as "1.3": one bar and three beats.
		if (row === queued?.section && position !== undefined) {
			const left = Math.max(0, queued.at - position);
			count.textContent = `${Math.floor(left)}.${Math.min(3, Math.floor((left % 1) * 4))}`;
		} else count.textContent = '';
	});
	updateReadout(position);
}

function sessionLoop(): void {
	tickSession();
	if (mode === 'session' && (playing || queued)) requestAnimationFrame(sessionLoop);
}

// ---- modes, messages, reports --------------------------------------------------------------------------------------

function setMode(next: ArrangementMode, byHand = false): void {
	mode = next;
	arrangement.hidden = mode !== 'arrangement';
	session.hidden = mode !== 'session';
	timelineTools.hidden = mode !== 'arrangement';
	arrangementButton.classList.toggle('on', mode === 'arrangement');
	sessionButton.classList.toggle('on', mode === 'session');
	if (byHand) post({ type: 'mode', mode });
	render();
}

function render(): void {
	songName.textContent = song ?? 'No song';
	songName.title = song ?? '';
	note.classList.toggle('warn', stale);
	note.textContent = stale
		? 'code does not parse, showing the last good state'
		: !song
			? 'Open a .strudel file'
			: !sampled
				? 'Play the song to see where each part plays'
				: '';
	if (mode === 'arrangement') {
		drawHeads();
		invalidate();
	} else {
		drawSession();
		sessionLoop();
	}
}

function report(): void {
	const clips = lanes.reduce((sum, lane) => sum + lane.clips.length, 0);
	const cells = sections.reduce((sum, _, row) => sum + lanes.filter((lane) => playsIn(lane, row)).length, 0);
	const position = now();
	post({
		type: 'state',
		mode,
		sections: sections.map((s) => s.label),
		lanes: lanes.length,
		clips,
		cells,
		playhead: position === undefined ? undefined : Math.round(songPosition(position, sections) * 100) / 100,
		playingScene: position === undefined ? -1 : sectionAt(sections, position),
		queued: queued?.section,
		width: mode === 'arrangement' ? width() : session.clientWidth,
		height: mode === 'arrangement' ? height() : session.clientHeight,
	});
}

window.addEventListener('message', (event: MessageEvent<ToArrangement>) => {
	const message = event.data;
	switch (message.type) {
		case 'model': {
			const songChanged = message.song !== song;
			const lengthChanged = songBars(message.sections) !== songBars(sections);
			song = message.song;
			tracks = message.tracks;
			sections = message.sections;
			lanes = message.lanes;
			sampled = message.sampled;
			stale = !!message.stale;
			if (songChanged) {
				scrollY = 0;
				queued = undefined;
			}
			if ((songChanged || lengthChanged) && !zoomedByHand) zoom = 0;
			render();
			return;
		}
		case 'clock':
			clock = { cycle: message.cycle, cps: message.cps, at: message.at };
			if (mode === 'arrangement') schedule();
			return;
		case 'playing':
			playing = message.on;
			if (!playing) {
				clock = undefined;
				queued = undefined;
			}
			if (mode === 'arrangement') schedule();
			else sessionLoop();
			return;
		case 'jump':
			if (message.state === 'queued') queued = { section: message.section, at: message.at };
			else if (queued?.section === message.section) queued = undefined;
			if (mode === 'session') sessionLoop();
			return;
		case 'mode':
			setMode(message.mode);
			return;
		case 'report':
			// After the next frame, so what is reported has been drawn.
			requestAnimationFrame(() => requestAnimationFrame(report));
			return;
	}
});

window.addEventListener('error', (event) => post({ type: 'log', message: `error: ${event.message}` }));
setMode(mode);
post({ type: 'ready' });
