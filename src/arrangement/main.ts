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
import { addPoint, type AutomationLaneView, type AutomationView, clampValue, movePoint, type Point, removePoint, snapCycle } from '../shared/automation.ts';
import { type ArrangementSection, cycleToBarBeat } from '../shared/controls.ts';
import { fitCanvas, pixelRatio, roundRect, themeColors } from '../ui/canvas.ts';
import { el, vscodeApi } from '../ui/dom.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';

const vscode = vscodeApi<FromArrangement>();
const post = (message: FromArrangement) => vscode.postMessage(message);

/** Kept by the page for its next start: how far it is zoomed and whether it follows the playhead. */
interface Saved {
	zoom?: number;
	follow: boolean;
	/** Automation lanes folded by hand, by name. */
	folded?: string[];
	snap?: boolean;
}
const saved: Saved = { follow: true, ...((vscode.getState() as Saved | undefined) ?? {}) };
const keep = () => vscode.setState({ zoom, follow, folded: [...folded], snap } satisfies Saved);

// Heights of the parts of the timeline, in CSS pixels.
const NUMBERS = 20;
const SECTIONS = 16;
const RULER = NUMBERS + SECTIONS;
const OVERVIEW = 14;
const LANE = 40;
const TITLE = 12;
/** An automation lane, open and folded (name and LED in one row, the curve thin). */
const AUTO = 48;
const AUTO_FOLDED = 20;
/** How near (CSS pixels) a pointer has to be to a breakpoint to take it. */
const HIT = 6;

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
/** The parts launched by hand from the grid, by column. */
let launches = new Map<number, ClipLaunchView>();
/** Pixels per bar, and the first pixel shown (horizontal) and the first lane pixel shown (vertical). */
let zoom = saved.zoom ?? 0;
let scrollX = 0;
let scrollY = 0;
let follow = saved.follow;
/** Zoomed by hand (or saved): a new song does not fit itself to the width then. */
let zoomedByHand = saved.zoom !== undefined;
let automation: AutomationView = { lanes: [], armed: false, recording: false, overridden: false };
const folded = new Set<string>(saved.folded ?? []);
let snap = saved.snap ?? true;
/** The breakpoint picked last (Delete removes it), and the lane being dragged, drawn from this copy until mouse-up. */
let selected: { key: string; index: number } | undefined;
let editing: { key: string; points: Point[] } | undefined;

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
const reenableButton = tool(timelineTools, 'Re-enable', 'Re-enable automation: a slider moved by hand turned its lane off. Click to let every lane play again', () => post({ type: 'automationReenable' }));
reenableButton.disabled = true;
const snapButton = tool(timelineTools, 'Snap', 'Snap automation breakpoints to the grid: a beat when beats show, else a bar', () => setSnap(!snap));
const followButton = tool(timelineTools, 'Follow', 'Keep the playhead in sight while the song plays (F)', () => setFollow(!follow));
tool(timelineTools, '-', 'Zoom out (-, or Ctrl+wheel)', () => zoomBy(1 / 1.5));
tool(timelineTools, '+', 'Zoom in (+, or Ctrl+wheel)', () => zoomBy(1.5));
tool(timelineTools, 'Fit', 'Show the whole song (0)', () => fit(true));

function setFollow(on: boolean): void {
	follow = on;
	followButton.classList.toggle('on', on);
	keep();
	invalidate();
}
setFollow(follow);

function setSnap(on: boolean): void {
	snap = on;
	snapButton.classList.toggle('on', on);
	keep();
}
setSnap(snap);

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
const PROBES = ['bg', 'raised', 'fg', 'dim', 'bar', 'beat', 'shade', 'section', 'section-fg', 'play', 'warn', 'focus', 'border', 'rec', 'editor'] as const;
const theme = themeColors(PROBES, app, () => invalidate());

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

// ---- automation lanes: geometry ------------------------------------------------------------------------------------

const autoHeight = (lane: AutomationLaneView) => (folded.has(lane.key) ? AUTO_FOLDED : AUTO);
/** Where each automation lane starts, from the top of the lanes, below the parts. */
function autoTops(): number[] {
	let top = tracks.length * LANE;
	return automation.lanes.map((lane) => {
		const at = top;
		top += autoHeight(lane);
		return at;
	});
}
const contentHeight = () => tracks.length * LANE + automation.lanes.reduce((sum, lane) => sum + autoHeight(lane), 0);
/** The points of a lane as drawn: the copy being dragged, else the host's. */
const pointsOf = (lane: AutomationLaneView) => (editing?.key === lane.key ? editing.points : lane.points);
const PAD = 5;
const valueY = (lane: AutomationLaneView, top: number, h: number, value: number) => {
	const span = lane.max - lane.min || 1;
	return top + PAD + (1 - (value - lane.min) / span) * (h - 2 * PAD);
};
const yValue = (lane: AutomationLaneView, top: number, h: number, y: number) => {
	const span = lane.max - lane.min || 1;
	return clampValue(lane.min + (1 - (y - top - PAD) / Math.max(1, h - 2 * PAD)) * span, lane.min, lane.max);
};
/** A beat when the grid draws beats, else a bar. */
const snapGrid = () => (snap ? (zoom >= 24 ? 0.25 : 1) : undefined);

/** The automation lane under a y of the timeline, with its top in canvas pixels. */
function autoAt(y: number): { lane: AutomationLaneView; top: number; h: number } | undefined {
	if (y < RULER || y >= height() - OVERVIEW) return undefined;
	const tops = autoTops();
	for (let i = 0; i < automation.lanes.length; i++) {
		const lane = automation.lanes[i];
		const top = RULER + tops[i] - scrollY;
		const h = autoHeight(lane);
		if (y >= top && y < top + h) return { lane, top, h };
	}
	return undefined;
}

/** The breakpoint of a lane within HIT pixels of (x, y). */
function pointAt(lane: AutomationLaneView, top: number, h: number, x: number, y: number): number | undefined {
	let best: number | undefined;
	let bestDistance = HIT;
	pointsOf(lane).forEach(([cycle, value], i) => {
		const distance = Math.hypot(cycle * zoom - scrollX - x, valueY(lane, top, h, value) - y);
		if (distance <= bestDistance) {
			best = i;
			bestDistance = distance;
		}
	});
	return best;
}

// ---- automation lanes: editing --------------------------------------------------------------------------------------
// Live's rules: a click on empty space adds a point, a drag moves one, a double click or Delete removes it, Shift moves
// the value finely. The file is written once per gesture, on mouse-up.

let drag: { key: string; lane: AutomationLaneView; top: number; h: number; index: number; startY: number; startValue: number; startX: number; moved: boolean } | undefined;
/** A point added by the first click of a double click is not removed by the double click. */
let lastAdded: { key: string; at: number } | undefined;

function startPointDrag(event: PointerEvent, hit: { lane: AutomationLaneView; top: number; h: number }, x: number, y: number): void {
	const { lane, top, h } = hit;
	let index = pointAt(lane, top, h, x, y);
	let points = pointsOf(lane);
	let added = false;
	if (index === undefined) {
		const cycle = Math.max(0, snapCycle((x + scrollX) / zoom, snapGrid()));
		({ points, index } = addPoint(points, [cycle, yValue(lane, top, h, y)]));
		added = true;
		lastAdded = { key: lane.key, at: Date.now() };
	}
	editing = { key: lane.key, points };
	selected = { key: lane.key, index };
	drag = { key: lane.key, lane, top, h, index, startY: y, startValue: points[index][1], startX: x, moved: added };
	timeline.setPointerCapture(event.pointerId);
	arrangement.focus();
	invalidate();
}

function dragTo(event: PointerEvent): void {
	if (!drag || !editing) return;
	const rect = timeline.getBoundingClientRect();
	const x = event.clientX - rect.left;
	const y = event.clientY - rect.top;
	if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) < 3) return;
	drag.moved = true;
	const { lane, top, h } = drag;
	const span = lane.max - lane.min || 1;
	// Shift: a tenth of the value per pixel, and the time stays.
	const value = event.shiftKey
		? clampValue(drag.startValue - ((y - drag.startY) / Math.max(1, h - 2 * PAD)) * span * 0.1, lane.min, lane.max)
		: yValue(lane, top, h, y);
	const cycle = event.shiftKey ? editing.points[drag.index][0] : Math.max(0, snapCycle((x + scrollX) / zoom, snapGrid()));
	editing = { key: drag.key, points: movePoint(editing.points, drag.index, [cycle, value]) };
	invalidate();
}

function endPointDrag(): void {
	const done = drag;
	drag = undefined;
	if (!done || !editing) return;
	// The copy is kept until the host's lane comes back (`setAutomation`), so the curve does not jump back for a frame
	// and a click right after a drag works on the dragged points.
	if (done.moved) post({ type: 'automationPoints', key: done.key, points: editing.points });
	invalidate();
}

function removeSelected(): boolean {
	const pick = selected;
	if (!pick) return false;
	const lane = automation.lanes.find((l) => l.key === pick.key);
	if (!lane || !pointsOf(lane)[pick.index]) return false;
	const points = removePoint(pointsOf(lane), pick.index);
	editing = { key: lane.key, points };
	selected = undefined;
	post({ type: 'automationPoints', key: lane.key, points });
	invalidate();
	return true;
}

/** The pointer over a lane: a hand on a breakpoint, a crosshair on empty space. */
function hover(event: PointerEvent): void {
	const rect = timeline.getBoundingClientRect();
	const x = event.clientX - rect.left;
	const y = event.clientY - rect.top;
	const hit = autoAt(y);
	timeline.style.cursor = !hit || folded.has(hit.lane.key) ? '' : pointAt(hit.lane, hit.top, hit.h, x, y) !== undefined ? 'grab' : 'crosshair';
}

function scrollBy(dx: number, dy: number): void {
	scrollX = clampScroll(scrollX + dx, zoom, totalBars(), width());
	const maxY = Math.max(0, contentHeight() - lanesHeight());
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
		return;
	}
	const hit = autoAt(y);
	if (hit && zoom && !folded.has(hit.lane.key) && event.button === 0) startPointDrag(event, hit, x, y);
});
timeline.addEventListener('pointermove', (event) => {
	if (overviewDrag) overviewTo(event.clientX - timeline.getBoundingClientRect().left);
	else if (drag) dragTo(event);
	else hover(event);
});
timeline.addEventListener('pointerup', () => {
	overviewDrag = false;
	endPointDrag();
});
timeline.addEventListener('pointercancel', () => endPointDrag());
timeline.addEventListener('dblclick', (event) => {
	const rect = timeline.getBoundingClientRect();
	const y = event.clientY - rect.top;
	if (y < RULER) return fit(true);
	if (y >= height() - OVERVIEW) return;
	const hit = autoAt(y);
	if (hit) {
		// A double click on a breakpoint removes it; the point the first click of it added stays.
		if (folded.has(hit.lane.key)) return;
		const index = pointAt(hit.lane, hit.top, hit.h, event.clientX - rect.left, y);
		if (index === undefined || (lastAdded?.key === hit.lane.key && Date.now() - lastAdded.at < 600)) return;
		selected = { key: hit.lane.key, index };
		removeSelected();
		return;
	}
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
	else if (event.key === 'Delete' || event.key === 'Backspace') {
		if (!removeSelected()) return;
	} else if (event.key === 'a' || event.key === 'A') {
		// Show or fold every automation lane.
		const all = automation.lanes.every((lane) => folded.has(lane.key));
		for (const lane of automation.lanes) {
			if (all) folded.delete(lane.key);
			else folded.add(lane.key);
		}
		keep();
		render();
	} else return;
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
	for (const lane of automation.lanes) {
		const head = headInner.appendChild(el('div', `head auto${lane.known ? '' : ' unknown'}`));
		head.style.height = `${autoHeight(lane)}px`;
		head.style.setProperty('--track-color', lane.color ?? 'var(--vscode-descriptionForeground)');
		const fold = head.appendChild(el('button', 'fold', folded.has(lane.key) ? '\u25B8' : '\u25BE'));
		fold.title = folded.has(lane.key) ? 'Show the lane (A: every lane)' : 'Fold the lane (A: every lane)';
		fold.addEventListener('click', () => {
			if (folded.has(lane.key)) folded.delete(lane.key);
			else folded.add(lane.key);
			keep();
			render();
		});
		const name = head.appendChild(el('span', 'name', lane.key));
		name.title = lane.known
			? `Automation of ${lane.key}, ${lane.points.length} points. Click empty space to add a point, drag to move (Shift: fine), double click or Delete to remove`
			: `${lane.key} is not a slider of this song: the lane stays in the file and does not play`;
		const led = head.appendChild(el('button', `led${lane.on ? ' on' : ''}`));
		led.title = lane.on ? 'The lane plays. Click to turn it off' : 'Off: the slider was moved by hand, or turned off here. Click to let the lane play';
		led.addEventListener('click', () => post({ type: 'automationOn', key: lane.key, on: !lane.on }));
	}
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
	if (fitCanvas(canvas, w, h)) layerDirty = true;
	if (layerDirty) {
		fitCanvas(layer, w, h);
		drawLayer(w, h);
		layerDirty = false;
	}
	const ratio = pixelRatio();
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
	const ratio = pixelRatio();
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
	g.fillStyle = theme.current.bg;
	g.fillRect(0, lanesTop, w, lanesBottom - lanesTop);
	const group = zoom < 12 ? 4 : 1;
	g.fillStyle = theme.current.shade;
	for (let b = first - (first % group); b < last; b += group) if ((b / group) % 2 === 1) g.fillRect(x0(b), lanesTop, group * zoom, lanesBottom - lanesTop);
	if (zoom >= 24) {
		g.fillStyle = theme.current.beat;
		for (let b = first; b < last; b++) for (let beat = 1; beat < 4; beat++) g.fillRect(Math.round(x0(b + beat / 4)), lanesTop, 1, lanesBottom - lanesTop);
	}
	g.fillStyle = theme.current.bar;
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
		g.fillStyle = theme.current.border;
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
	const tops = autoTops();
	automation.lanes.forEach((lane, i) => {
		const top = lanesTop + tops[i] - scrollY;
		const lh = autoHeight(lane);
		if (top > lanesBottom || top + lh < lanesTop) return;
		drawAutomation(g, lane, top, lh, w);
	});
	// A stronger line where each section starts.
	g.fillStyle = theme.current.dim;
	g.globalAlpha = 0.5;
	for (const section of sections) g.fillRect(Math.round(x0(section.start)), lanesTop, 1, lanesBottom - lanesTop);
	g.globalAlpha = 1;
	g.restore();

	// Ruler: bar numbers, then the sections as blocks with their names.
	g.fillStyle = theme.current.raised;
	g.fillRect(0, 0, w, RULER);
	g.fillStyle = theme.current.border;
	g.fillRect(0, RULER - 1, w, 1);
	g.font = `10px ${getComputedStyle(document.body).fontFamily}`;
	g.textBaseline = 'middle';
	for (let b = first - (first % step); b < last; b += step) {
		const x = Math.round(x0(b));
		g.fillStyle = theme.current.bar;
		g.fillRect(x, NUMBERS - 6, 1, 6);
		g.fillStyle = theme.current.dim;
		g.fillText(String(b + 1), x + 3, NUMBERS / 2);
	}
	sections.forEach((section) => {
		const x = x0(section.start) + 1;
		const sw = section.cycles * zoom - 2;
		if (x > w || x + sw < 0) return;
		g.fillStyle = theme.current.section;
		roundRect(g, x, NUMBERS, Math.max(1, sw), SECTIONS - 2, 3);
		g.fill();
		if (sw > 18) {
			g.save();
			g.beginPath();
			g.rect(x, NUMBERS, sw, SECTIONS);
			g.clip();
			g.fillStyle = theme.current['section-fg'];
			g.fillText(section.label, Math.max(x, 0) + 4, NUMBERS + (SECTIONS - 2) / 2);
			g.restore();
		}
	});

	// Overview: the whole song, one mark per clip and lane, the part in view outlined.
	const oy = h - OVERVIEW;
	g.fillStyle = theme.current.raised;
	g.fillRect(0, oy, w, OVERVIEW);
	if (bars) {
		const scale = w / bars;
		const rows = Math.max(1, tracks.length);
		const pitch = (OVERVIEW - 4) / rows;
		const rowH = Math.max(1, Math.min(2, pitch));
		tracks.forEach((track, index) => {
			g.fillStyle = track.color ?? theme.current.dim;
			for (const clip of lanes[index]?.clips ?? []) g.fillRect(clip.start * scale, oy + 2 + index * pitch, Math.max(1, clip.bars * scale), rowH);
		});
		g.strokeStyle = theme.current.focus;
		g.lineWidth = 1;
		g.strokeRect(Math.round((scrollX / zoom) * scale) + 0.5, oy + 0.5, Math.max(4, (w / zoom) * scale) - 1, OVERVIEW - 1);
	}
}

/**
 * One automation lane: the area under the curve at 18% of the part's color, the line, and the breakpoints as small
 * caps in the look of the Devices view's knobs (editor background, a ring in the part's color). A lane that is off is
 * drawn dashed at half strength, as Live greys an overridden envelope.
 */
function drawAutomation(g: CanvasRenderingContext2D, lane: AutomationLaneView, top: number, h: number, w: number): void {
	const color = lane.color ?? theme.current.dim;
	g.fillStyle = theme.current.border;
	g.fillRect(0, top + h - 1, w, 1);
	const points = pointsOf(lane);
	if (!points.length) return;
	const open = !folded.has(lane.key);
	const x = (cycle: number) => cycle * zoom - scrollX;
	const y = (value: number) => (open ? valueY(lane, top, h, value) : top + 3 + (1 - (value - lane.min) / (lane.max - lane.min || 1)) * (h - 8));
	const left = Math.min(0, x(points[0][0]));
	const right = Math.max(w, x(points[points.length - 1][0]));
	const path = new Path2D();
	path.moveTo(left, y(points[0][1]));
	for (const [cycle, value] of points) path.lineTo(x(cycle), y(value));
	path.lineTo(right, y(points[points.length - 1][1]));
	g.save();
	g.globalAlpha = lane.on && lane.known ? 1 : 0.5;
	if (open) {
		const area = new Path2D(path);
		area.lineTo(right, top + h - 1);
		area.lineTo(left, top + h - 1);
		area.closePath();
		g.globalAlpha *= 0.18;
		g.fillStyle = color;
		g.fill(area);
		g.globalAlpha /= 0.18;
	}
	g.strokeStyle = color;
	g.lineWidth = open ? 1.5 : 1;
	g.lineJoin = 'round';
	if (!lane.on) g.setLineDash([4, 3]);
	g.stroke(path);
	g.setLineDash([]);
	if (open) {
		points.forEach(([cycle, value], i) => {
			const px = x(cycle);
			if (px < -HIT || px > w + HIT) return;
			const picked = selected?.key === lane.key && selected.index === i;
			g.beginPath();
			g.arc(px, y(value), 3, 0, Math.PI * 2);
			g.fillStyle = picked ? color : theme.current.editor;
			g.fill();
			g.lineWidth = 1.5;
			g.strokeStyle = color;
			g.stroke();
			if (picked) {
				// The value in a pill above the point, as the peak hold of the Faders view.
				const label = String(Math.round(value * 1000) / 1000);
				g.font = `10px ${getComputedStyle(document.body).fontFamily}`;
				const tw = g.measureText(label).width + 8;
				const ly = Math.max(top + 1, y(value) - 18);
				g.fillStyle = theme.current.raised;
				roundRect(g, px - tw / 2, ly, tw, 13, 3);
				g.fill();
				g.fillStyle = theme.current.fg;
				g.textBaseline = 'middle';
				g.fillText(label, px - tw / 2 + 4, ly + 7);
			}
		});
		// The slider's range at the left edge.
		g.globalAlpha = 0.7;
		g.fillStyle = theme.current.dim;
		g.font = `9.5px ${getComputedStyle(document.body).fontFamily}`;
		g.textBaseline = 'top';
		g.fillText(String(lane.max), 3, top + 2);
		g.textBaseline = 'bottom';
		g.fillText(String(lane.min), 3, top + h - 2);
	}
	g.restore();
}

function drawClip(g: CanvasRenderingContext2D, track: ArrangementTrack, lane: Lane, clip: Lane['clips'][number], x: number, y: number, w: number, h: number): void {
	const color = track.color ?? theme.current.dim;
	g.save();
	roundRect(g, x, y, w, h, 3);
	g.clip();
	// The body: the track color at 22% over the lane.
	g.fillStyle = theme.current.bg;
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
	ctx.fillStyle = theme.current.play;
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

function launch(section: number): void {
	post({ type: 'launch', section });
}

/**
 * A cell: as Live's clip launch, the part loops that section from the next bar line and the others go on. The cell
 * that loops already stops it, and so does an empty cell.
 */
function launchCell(row: number, column: number, filled: boolean): void {
	const current = launches.get(column);
	if (!filled || current?.section === row) post({ type: 'launchClip', chain: column });
	else post({ type: 'launchClip', chain: column, section: row });
}

/** What column `column` plays at `position`, and what waits: its own launch, else the song's section and scene. */
function columnState(column: number, scene: number, position: number | undefined): { playing: number; queued?: number; launched: boolean } {
	const own = launches.get(column);
	if (!own) return { playing: scene, ...(queued ? { queued: queued.section } : {}), launched: false };
	if (position !== undefined && position >= own.at) return { playing: own.section ?? -1, launched: true };
	return { playing: scene, queued: own.section ?? -2, launched: true };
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
				slot.title = `${track.name} in ${section.label}. Click: ${track.name} alone loops ${section.label} from the next bar, the other parts go on; click again to stop it`;
			} else slot.title = `${track.name} is silent in ${section.label}. Click: stop ${track.name} at the next bar`;
			slot.addEventListener('click', () => launchCell(row, column, filled));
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
	sceneButtons.forEach((button, row) => {
		button.classList.toggle('playing', row === scene && !launches.size);
		button.classList.toggle('queued', row === queued?.section);
	});
	tracks.forEach((_, column) => {
		const state = columnState(column, scene, position);
		slotCells.forEach((cells, row) => {
			const slot = cells[column];
			if (!slot) return;
			const filled = slot.classList.contains('filled');
			slot.classList.toggle('playing', row === state.playing && filled);
			slot.classList.toggle('queued', row === state.queued && filled);
			slot.classList.toggle('launched', row === state.playing && state.launched && filled);
			if (row !== state.playing || !filled) slot.querySelector('.progress')?.remove();
			else if (position !== undefined) progressBar(slot, cellProgress(column, row, position));
		});
		// A part stopping at the next bar: its column's title blinks.
		grid.children[column]?.classList.toggle('stopping', state.queued === -2);
		grid.children[column]?.classList.toggle('stopped', state.launched && state.playing === -1);
	});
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

/** How far into its loop or section the cell that plays is, 0 to 1. */
function cellProgress(column: number, row: number, position: number): number {
	const section = sections[row];
	if (!section) return 0;
	const own = launches.get(column);
	const into = own && position >= own.at ? (position - own.at) % section.cycles : songPosition(position, sections) - section.start;
	return Math.min(1, Math.max(0, into / section.cycles));
}

function progressBar(slot: HTMLElement, progress: number): void {
	const bar = (slot.querySelector('.progress') as HTMLElement | null) ?? slot.appendChild(el('span', 'progress'));
	bar.style.width = `${progress * 100}%`;
}

function sessionLoop(): void {
	tickSession();
	if (mode === 'session' && (playing || queued)) requestAnimationFrame(sessionLoop);
}

// ---- modes, messages, reports --------------------------------------------------------------------------------------

/** The host says which view this page is: strdltn::Arrangement draws the timeline, strdltn::Session the grid. */
function setMode(next: ArrangementMode): void {
	mode = next;
	arrangement.hidden = mode !== 'arrangement';
	session.hidden = mode !== 'session';
	timelineTools.hidden = mode !== 'arrangement';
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
	reenableButton.disabled = !automation.overridden;
	reenableButton.classList.toggle('lit', automation.overridden);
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
		automationLanes: mode === 'arrangement' ? automation.lanes.length : 0,
		automationPoints: automation.lanes.reduce((sum, lane) => sum + lane.points.length, 0),
		reenable: !reenableButton.disabled,
		width: mode === 'arrangement' ? width() : session.clientWidth,
		height: mode === 'arrangement' ? height() : session.clientHeight,
	});
}

/** The host's lanes. A drag in progress keeps its own copy; a finished one gives way to what was written. */
function setAutomation(next: AutomationView): void {
	automation = next;
	if (!drag) editing = undefined;
	const pick = selected;
	if (pick && !automation.lanes.find((lane) => lane.key === pick.key)?.points[pick.index]) selected = undefined;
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
			if (message.automation) setAutomation(message.automation);
			if (songChanged) {
				scrollY = 0;
				queued = undefined;
			}
			if ((songChanged || lengthChanged) && !zoomedByHand) zoom = 0;
			render();
			return;
		}
		case 'automation':
			setAutomation(message.automation);
			render();
			return;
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
		case 'clipLaunches':
			launches = new Map(message.launches.flatMap((launch) => {
				const column = lanes.findIndex((lane) => lane.chain === launch.chain);
				return column >= 0 ? [[column, launch] as const] : [];
			}));
			if (mode === 'session') sessionLoop();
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
