// The drawing of the Arrangement's timeline: the ruler with bar numbers and section blocks, a lane per part with
// its clips, the automation lanes, the overview strip and the playhead. One canvas for everything but the playhead,
// drawn again only when something changed; the page (main.ts) owns the state and hands it over as a `TimelineView`.
import { type ArrangementTrack, type Lane, type LoopBrace, rulerStep, songBars, textOn } from '../shared/arrangement.ts';
import type { AutomationLaneView, Point } from '../shared/automation.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import { hatch, roundRect } from '../ui/canvas.ts';
import type { ClipSpot } from './state.ts';

/** Heights of the parts of the timeline, in CSS pixels. */
export const NUMBERS = 20;
export const SECTIONS = 16;
export const RULER = NUMBERS + SECTIONS;
/** The row of the loop brace, on top of the bar numbers. */
export const LOOP = 7;
export const OVERVIEW = 14;
export const LANE = 40;
export const TITLE = 12;
/** How near (CSS pixels) a pointer has to be to a breakpoint to take it. */
export const HIT = 6;

/** Everything the drawing reads, at one moment. */
export interface TimelineView {
	zoom: number;
	scrollX: number;
	scrollY: number;
	tracks: ArrangementTrack[];
	sections: ArrangementSection[];
	lanes: Lane[];
	automation: AutomationLaneView[];
	/** Where each automation lane is drawn (state.ts `autoBoxes`); undefined while automation is hidden. */
	autoBoxes: ({ top: number; h: number; onPart: boolean } | undefined)[];
	/** The lane's points as drawn: the ones being dragged, else the host's. */
	pointsOf(lane: AutomationLaneView): Point[];
	valueY(lane: AutomationLaneView, top: number, h: number, value: number): number;
	folded: ReadonlySet<string>;
	selected?: { key: string; index: number };
	/** The picked clip, the outline of a clip being dragged, and the insert marker of the part lanes. */
	clipMarks?: { pick?: ClipSpot; ghost?: ClipSpot; marker?: { lane: number; bar: number } };
	loop?: (LoopBrace & { picked: boolean }) | undefined;
	colors: Record<string, string>;
	font: string;
}

/** The whole layer: lanes, clips, automation, section lines, ruler and overview. */
export function drawLayer(g: CanvasRenderingContext2D, view: TimelineView, w: number, h: number): void {
	g.clearRect(0, 0, w, h);
	const bars = songBars(view.sections);
	const first = Math.max(0, Math.floor(view.scrollX / view.zoom));
	const last = Math.min(bars, Math.ceil((view.scrollX + w) / view.zoom));
	drawGrid(g, view, w, h, first, last);
	g.save();
	g.beginPath();
	g.rect(0, RULER, w, h - OVERVIEW - RULER);
	g.clip();
	drawLanes(g, view, w, h);
	g.restore();
	drawRuler(g, view, w, first, last);
	drawLoop(g, view);
	drawCursorFlag(g, view);
	drawOverview(g, view, w, h, bars);
}

const xOf = (view: TimelineView, bar: number) => bar * view.zoom - view.scrollX;

/** The lanes' background, the alternate shading of bar groups, beats when there is room, and bar lines. */
function drawGrid(g: CanvasRenderingContext2D, view: TimelineView, w: number, h: number, first: number, last: number): void {
	const { colors, zoom } = view;
	const top = RULER;
	const height = h - OVERVIEW - RULER;
	g.fillStyle = colors.bg ?? '';
	g.fillRect(0, top, w, height);
	const group = zoom < 12 ? 4 : 1;
	g.fillStyle = colors.shade ?? '';
	for (let b = first - (first % group); b < last; b += group) if ((b / group) % 2 === 1) g.fillRect(xOf(view, b), top, group * zoom, height);
	if (zoom >= 24) {
		g.fillStyle = colors.beat ?? '';
		for (let b = first; b < last; b++) for (let beat = 1; beat < 4; beat++) g.fillRect(Math.round(xOf(view, b + beat / 4)), top, 1, height);
	}
	g.fillStyle = colors.bar ?? '';
	const lineEvery = zoom >= 6 ? 1 : 4;
	for (let b = first - (first % lineEvery); b <= last; b += lineEvery) g.fillRect(Math.round(xOf(view, b)), top, 1, height);
}

/** A lane per part with its clips, the automation lanes under them, and a stronger line where each section starts. */
function drawLanes(g: CanvasRenderingContext2D, view: TimelineView, w: number, h: number): void {
	const bottom = h - OVERVIEW;
	view.tracks.forEach((track, index) => {
		const top = RULER + index * LANE - view.scrollY;
		if (top > bottom || top + LANE < RULER) return;
		g.fillStyle = view.colors.border ?? '';
		g.fillRect(0, top + LANE - 1, w, 1);
		const lane = view.lanes[index];
		if (!lane) return;
		g.globalAlpha = track.muted ? 0.42 : 1;
		for (const clip of lane.clips) {
			const x = xOf(view, clip.start);
			const cw = clip.bars * view.zoom;
			if (x <= w && x + cw >= 0) drawClip(g, view, track, lane, clip, { x, y: top + 1, w: Math.max(1, cw - 1), h: LANE - 3 });
		}
		g.globalAlpha = 1;
		drawClipMarks(g, view, index, top);
	});
	view.automation.forEach((lane, i) => {
		const box = view.autoBoxes[i];
		if (!box) return;
		const top = RULER + box.top - view.scrollY;
		if (top <= bottom && top + box.h >= RULER) drawAutomation(g, view, lane, { top, h: box.h, w, onPart: box.onPart });
	});
	g.fillStyle = view.colors.dim ?? '';
	g.globalAlpha = 0.5;
	for (const section of view.sections) g.fillRect(Math.round(xOf(view, section.start)), RULER, 1, bottom - RULER);
	g.globalAlpha = 1;
}

/** On one part lane: the picked clip outlined, where a dragged clip would land dashed, and the insert marker. */
function drawClipMarks(g: CanvasRenderingContext2D, view: TimelineView, lane: number, top: number): void {
	const marks = view.clipMarks;
	if (!marks) return;
	g.strokeStyle = view.colors.focus ?? '';
	g.lineWidth = 2;
	const outline = (spot: ClipSpot) => g.strokeRect(xOf(view, spot.start) + 1, top + 2, Math.max(2, spot.bars * view.zoom - 3), LANE - 5);
	if (marks.pick?.lane === lane) {
		outline(marks.pick);
		if (marks.pick.range) {
			g.globalAlpha = 0.25;
			g.fillStyle = view.colors.focus ?? '';
			g.fillRect(xOf(view, marks.pick.start), top + 1, marks.pick.bars * view.zoom, LANE - 3);
			g.globalAlpha = 1;
		}
	}
	if (marks.ghost?.lane === lane) {
		g.setLineDash([4, 3]);
		outline(marks.ghost);
		g.setLineDash([]);
	}
	if (marks.marker?.lane === lane) {
		const x = Math.round(xOf(view, marks.marker.bar));
		// Dark beside light, so it shows on a clip of any color.
		g.fillStyle = view.colors.bg ?? '';
		g.fillRect(x - 2, top, 4, LANE - 1);
		g.fillStyle = view.colors.fg ?? '';
		g.fillRect(x - 1, top, 2, LANE - 1);
	}
	g.lineWidth = 1;
}

/** Bar numbers, then the sections as blocks with their names. */
function drawRuler(g: CanvasRenderingContext2D, view: TimelineView, w: number, first: number, last: number): void {
	const { colors } = view;
	g.fillStyle = colors.raised ?? '';
	g.fillRect(0, 0, w, RULER);
	g.fillStyle = colors.border ?? '';
	g.fillRect(0, RULER - 1, w, 1);
	g.font = `10px ${view.font}`;
	g.textBaseline = 'middle';
	const step = rulerStep(view.zoom);
	for (let b = first - (first % step); b < last; b += step) {
		const x = Math.round(xOf(view, b));
		g.fillStyle = colors.bar ?? '';
		g.fillRect(x, NUMBERS - 6, 1, 6);
		g.fillStyle = colors.dim ?? '';
		g.fillText(String(b + 1), x + 3, NUMBERS / 2);
	}
	for (const section of view.sections) {
		const x = xOf(view, section.start) + 1;
		const sw = section.cycles * view.zoom - 2;
		if (x > w || x + sw < 0) continue;
		g.fillStyle = colors.section ?? '';
		roundRect(g, x, NUMBERS, Math.max(1, sw), SECTIONS - 2, 3);
		g.fill();
		if (sw <= 18) continue;
		g.save();
		g.beginPath();
		g.rect(x, NUMBERS, sw, SECTIONS);
		g.clip();
		g.fillStyle = colors['section-fg'] ?? '';
		g.fillText(section.label, Math.max(x, 0) + 4, NUMBERS + (SECTIONS - 2) / 2);
		g.restore();
	}
}

/** The loop brace: a bar with two feet, pale while the loop is off. */
function drawLoop(g: CanvasRenderingContext2D, { loop, zoom, scrollX, colors }: TimelineView): void {
	if (!loop) return;
	const [x, w] = [loop.start * zoom - scrollX, loop.bars * zoom];
	g.save();
	g.globalAlpha = loop.on ? 1 : 0.45;
	g.fillStyle = colors[loop.picked ? 'focus' : 'fg'] ?? '';
	g.fillRect(x, 1, w, 4);
	g.fillRect(x, 1, 2, LOOP + 1);
	g.fillRect(x + w - 2, 1, 2, LOOP + 1);
	g.restore();
}

/** The cursor's place on the ruler: a small flag over its bar line. */
function drawCursorFlag(g: CanvasRenderingContext2D, view: TimelineView): void {
	const bar = view.clipMarks?.marker?.bar;
	if (bar === undefined) return;
	const x = Math.round(xOf(view, bar));
	g.fillStyle = view.colors.fg ?? '';
	g.beginPath();
	g.moveTo(x - 5, RULER - 7);
	g.lineTo(x + 5, RULER - 7);
	g.lineTo(x, RULER - 1);
	g.closePath();
	g.fill();
}

/** The whole song, one mark per clip and lane, the part in view outlined. */
function drawOverview(g: CanvasRenderingContext2D, view: TimelineView, w: number, h: number, bars: number): void {
	const oy = h - OVERVIEW;
	g.fillStyle = view.colors.raised ?? '';
	g.fillRect(0, oy, w, OVERVIEW);
	if (!bars) return;
	const scale = w / bars;
	const pitch = (OVERVIEW - 4) / Math.max(1, view.tracks.length);
	const rowH = Math.max(1, Math.min(2, pitch));
	view.tracks.forEach((track, index) => {
		g.fillStyle = track.color ?? view.colors.dim ?? '';
		for (const clip of view.lanes[index]?.clips ?? []) g.fillRect(clip.start * scale, oy + 2 + index * pitch, Math.max(1, clip.bars * scale), rowH);
	});
	g.strokeStyle = view.colors.focus ?? '';
	g.lineWidth = 1;
	g.strokeRect(Math.round((view.scrollX / view.zoom) * scale) + 0.5, oy + 0.5, Math.max(4, (w / view.zoom) * scale) - 1, OVERVIEW - 1);
}

/**
 * One automation lane: the area under the curve at 18% of the part's color, the line, and the breakpoints as small
 * caps in the look of the Devices view's knobs. A lane that is off is drawn dashed at half strength, as Live greys an
 * overridden envelope.
 */
/** The straight pieces a bent segment is drawn in. */
const BEND_STEPS = 24;

function drawAutomation(g: CanvasRenderingContext2D, view: TimelineView, lane: AutomationLaneView, box: { top: number; h: number; w: number; onPart: boolean }): void {
	const { top, h, w, onPart } = box;
	const color = lane.color ?? view.colors.dim ?? '';
	// Over a part's row the clips are underneath: no line of its own and no area under the curve.
	if (!onPart) {
		g.fillStyle = view.colors.border ?? '';
		g.fillRect(0, top + h - 1, w, 1);
	}
	const points = view.pointsOf(lane);
	const firstPoint = points[0];
	const lastPoint = points[points.length - 1];
	if (!firstPoint || !lastPoint) return;
	const open = onPart || !view.folded.has(lane.key);
	const x = (cycle: number) => xOf(view, cycle);
	const y = (value: number) => (open ? view.valueY(lane, top, h, value) : top + 3 + (1 - (value - lane.min) / (lane.max - lane.min || 1)) * (h - 8));
	const left = Math.min(0, x(firstPoint[0]));
	const right = Math.max(w, x(lastPoint[0]));
	const path = new Path2D();
	path.moveTo(left, y(firstPoint[1]));
	points.forEach(([cycle, value, bend], i) => {
		path.lineTo(x(cycle), y(value));
		const next = points[i + 1];
		// A bent segment, as the song plays it: t^bend, drawn in short straight pieces.
		if (bend && next) for (let k = 1; k < BEND_STEPS; k++) path.lineTo(x(cycle + ((next[0] - cycle) * k) / BEND_STEPS), y(value + (next[1] - value) * (k / BEND_STEPS) ** bend));
	});
	path.lineTo(right, y(lastPoint[1]));
	g.save();
	g.globalAlpha = lane.on ? 1 : 0.5;
	if (open && !onPart) {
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
		drawBreakpoints(g, view, lane, points, { x, y, w, top, color });
		drawRange(g, view, lane, top, h);
	}
	g.restore();
}

function drawBreakpoints(g: CanvasRenderingContext2D, view: TimelineView, lane: AutomationLaneView, points: Point[], at: { x: (c: number) => number; y: (v: number) => number; w: number; top: number; color: string }): void {
	points.forEach(([cycle, value], i) => {
		const px = at.x(cycle);
		if (px < -HIT || px > at.w + HIT) return;
		const picked = view.selected?.key === lane.key && view.selected.index === i;
		g.beginPath();
		g.arc(px, at.y(value), 3, 0, Math.PI * 2);
		g.fillStyle = picked ? at.color : (view.colors.editor ?? '');
		g.fill();
		g.lineWidth = 1.5;
		g.strokeStyle = at.color;
		g.stroke();
		if (!picked) return;
		// The value in a pill above the point, as the peak hold of the Faders view.
		const label = String(Math.round(value * 1000) / 1000);
		g.font = `10px ${view.font}`;
		const tw = g.measureText(label).width + 8;
		const ly = Math.max(at.top + 1, at.y(value) - 18);
		g.fillStyle = view.colors.raised ?? '';
		roundRect(g, px - tw / 2, ly, tw, 13, 3);
		g.fill();
		g.fillStyle = view.colors.fg ?? '';
		g.textBaseline = 'middle';
		g.fillText(label, px - tw / 2 + 4, ly + 7);
	});
}

/** The slider's range at the left edge of its lane. */
function drawRange(g: CanvasRenderingContext2D, view: TimelineView, lane: AutomationLaneView, top: number, h: number): void {
	g.globalAlpha = 0.7;
	g.fillStyle = view.colors.dim ?? '';
	g.font = `9.5px ${view.font}`;
	g.textBaseline = 'top';
	g.fillText(String(lane.max), 3, top + 2);
	g.textBaseline = 'bottom';
	g.fillText(String(lane.min), 3, top + h - 2);
}

/**
 * A clip: its title strip with the section's name, and a preview of notes by pitch, drum ticks, or hit density. A clip of
 * a part made by code is read-only: a lighter body under diagonal stripes, a lock in its title strip, and "code" for a name.
 */
function drawClip(g: CanvasRenderingContext2D, view: TimelineView, track: ArrangementTrack, lane: Lane, clip: Lane['clips'][number], box: { x: number; y: number; w: number; h: number }): void {
	const { x, y, w, h } = box;
	const color = track.color ?? view.colors.dim ?? '';
	const locked = !!lane.generated;
	g.save();
	roundRect(g, x, y, w, h, 3);
	g.clip();
	// The body: the track color at 22% over the lane (12% under the stripes of a read-only clip).
	const body = locked ? 0.12 : 0.22;
	g.fillStyle = view.colors.bg ?? '';
	g.fillRect(x, y, w, h);
	g.globalAlpha *= body;
	g.fillStyle = color;
	g.fillRect(x, y, w, h);
	g.globalAlpha /= body;
	if (locked) {
		g.globalAlpha *= 0.35;
		g.strokeStyle = color;
		g.lineWidth = 1;
		hatch(g, x, y + TITLE, w, h - TITLE);
		g.globalAlpha /= 0.35;
	}
	g.fillStyle = color;
	g.fillRect(x, y, w, TITLE);
	if (w > 24) drawClipTitle(g, view, track, locked ? 'code' : (clip.key ?? view.sections[clip.section]?.label ?? ''), { x, y, locked });
	const bodyH = h - TITLE - 3;
	if (bodyH >= 6) drawClipBody(g, view, lane, clip, { x, top: y + TITLE + 2, w, h: bodyH }, color);
	g.restore();
}

/** The name in a clip's title strip, after a lock when the clip is read-only. A clip in clip form is named by its key. */
function drawClipTitle(g: CanvasRenderingContext2D, view: TimelineView, track: ArrangementTrack, name: string, at: { x: number; y: number; locked: boolean }): void {
	const ink = textOn(track.color);
	let left = at.x + 4;
	if (at.locked) {
		drawLock(g, left, at.y + 2, ink);
		left += 10;
	}
	g.fillStyle = ink;
	g.font = `600 10px ${view.font}`;
	g.textBaseline = 'middle';
	g.fillText(name, left, at.y + TITLE / 2 + 0.5);
}

/** A padlock 7 pixels wide and 8 high: a shackle over a body. */
function drawLock(g: CanvasRenderingContext2D, x: number, y: number, ink: string): void {
	g.strokeStyle = ink;
	g.fillStyle = ink;
	g.lineWidth = 1.2;
	g.beginPath();
	g.arc(x + 3.5, y + 3.5, 2, Math.PI, 0);
	g.lineTo(x + 5.5, y + 4);
	g.moveTo(x + 1.5, y + 3.5);
	g.lineTo(x + 1.5, y + 4);
	g.stroke();
	g.fillRect(x, y + 4, 7, 4.5);
	g.lineWidth = 1;
}

function drawClipBody(g: CanvasRenderingContext2D, view: TimelineView, lane: Lane, clip: Lane['clips'][number], box: { x: number; top: number; w: number; h: number }, color: string): void {
	const { x, top, w, h } = box;
	const prev = g.globalAlpha;
	g.globalAlpha = prev * 0.85;
	g.fillStyle = color;
	if (clip.pitched && lane.low !== undefined && lane.high !== undefined) {
		const range = Math.max(1, lane.high - lane.low);
		const noteW = Math.max(1.5, Math.min(6, view.zoom / 16));
		for (const n of clip.notes) g.fillRect(x + n.x * w, top + (1 - (n.p - lane.low) / range) * (h - 2), noteW, 2);
	}
	if (clip.ticks.length && view.zoom >= 16) {
		for (const t of clip.ticks) g.fillRect(x + t * w, top + 2, 1.5, h - 4);
	} else if (!clip.pitched) {
		const barW = clip.bars ? w / clip.bars : w;
		clip.density.forEach((d, i) => {
			const dh = Math.max(1, d * (h - 2));
			g.fillRect(x + i * barW + 1, top + h - dh, Math.max(1, barW - 2), dh);
		});
	}
	g.globalAlpha = prev;
}

/** The green line where the song is, its cap on the ruler, and its mark on the overview. */
export function drawPlayhead(g: CanvasRenderingContext2D, view: TimelineView, at: number, w: number, h: number): void {
	const x = Math.round(xOf(view, at)) + 0.5;
	if (x < 0 || x > w) return;
	g.fillStyle = view.colors.play ?? '';
	g.fillRect(x - 0.5, NUMBERS, 1, h - NUMBERS - OVERVIEW);
	g.beginPath();
	g.moveTo(x - 4, NUMBERS - 7);
	g.lineTo(x + 4, NUMBERS - 7);
	g.lineTo(x, NUMBERS);
	g.closePath();
	g.fill();
	const bars = songBars(view.sections);
	if (bars) g.fillRect((at / bars) * w, h - OVERVIEW, 1, OVERVIEW);
}
