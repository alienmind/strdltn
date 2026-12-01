// The editing of automation on the timeline, by Live's rules: a click on empty space adds a breakpoint, a drag moves one
// (Shift: the value finely), a double click or Delete removes it. A drag on the line between two points moves that
// segment up or down, Shift-drag on it bends it into a curve; a drag from empty space draws the curve by hand. The song
// is written once per gesture, on mouse-up. The pane (pane.ts) routes the pointer here; the points being edited live in
// the panel's state.
import { addPoint, movePoint, type Point, removePoint, snapCycle, valueAt } from '../shared/automation.ts';
import { bendSegment, drawInto, moveSegment, segmentAt } from '../shared/automationShape.ts';
import { must } from '../shared/must.ts';
import { autoAt, editable, fineValue, type LaneHit, type PaneHost, pointAt, pointsOf, snapGrid, valueY, yValue } from './state.ts';

/** `point`: a breakpoint dragged. `segment` and `bend`: the line between two. `press`: on empty space, a click or a drawing. */
type Mode = 'point' | 'segment' | 'bend' | 'press' | 'draw';

interface Drag extends LaneHit {
	mode: Mode;
	key: string;
	index: number;
	startY: number;
	startValue: number;
	startX: number;
	/** The lane's points when the gesture began. */
	start: Point[];
	/** A drawing: its value by cycle, so a pointer that goes back draws over itself. */
	drawn: Map<number, number>;
	moved: boolean;
}

/** A double click within this many milliseconds of the click that added a point does not remove it. */
const ADD_GUARD = 600;
/** How near the line, in pixels, a press takes the segment instead of drawing. */
const LINE_HIT = 6;
/** A drawing keeps as few points as stay this near it, as a share of the lane's range. */
const DRAW_TOLERANCE = 0.01;
/** The cycles a drawing is sampled at. */
const DRAW_GRID = 1 / 64;

export class AutomationEditor {
	private drag: Drag | undefined;
	/** A point added by the first click of a double click is not removed by the double click. */
	private lastAdded: { key: string; at: number } | undefined;

	constructor(
		private readonly host: PaneHost,
		/** The timeline: it takes the pointer capture and shows the cursor. */
		private readonly surface: HTMLElement,
		/** Focused on a click, so Delete reaches the keyboard handler. */
		private readonly focusTarget: HTMLElement,
		private readonly invalidate: () => void,
	) {}

	get dragging(): boolean {
		return this.drag !== undefined;
	}

	/** A press on a lane: a breakpoint, the line between two, or empty space. */
	start(event: PointerEvent, hit: LaneHit, x: number, y: number): void {
		const state = this.host.state;
		const points = pointsOf(state, hit.lane);
		const point = pointAt(state, hit, x, y);
		const segment = point === undefined ? this.lineAt(hit, x, y) : undefined;
		const mode: Mode = point !== undefined ? 'point' : segment !== undefined ? (event.shiftKey ? 'bend' : 'segment') : 'press';
		const index = point ?? segment ?? -1;
		state.editing = { key: hit.lane.key, points: points.map((p): Point => [...p] as Point) };
		state.selected = point === undefined ? undefined : { key: hit.lane.key, index: point };
		this.drag = { ...hit, mode, key: hit.lane.key, index, startY: y, startX: x, startValue: points[index]?.[1] ?? 0, start: state.editing.points, drawn: new Map(), moved: false };
		this.surface.setPointerCapture(event.pointerId);
		this.focusTarget.focus();
		this.invalidate();
	}

	move(event: PointerEvent): void {
		const state = this.host.state;
		const drag = this.drag;
		if (!drag || !state.editing) return;
		const rect = this.surface.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) < 3) return;
		drag.moved = true;
		if (drag.mode === 'press') this.startDrawing(drag);
		state.editing = { key: drag.key, points: this.shaped(drag, event, x, y) };
		this.invalidate();
	}

	/** The points as the gesture has them now. */
	private shaped(drag: Drag, event: PointerEvent, x: number, y: number): Point[] {
		const state = this.host.state;
		const { lane, top, h } = drag;
		const cycle = Math.max(0, (x + state.scrollX) / state.zoom);
		switch (drag.mode) {
			case 'segment':
				return moveSegment(drag.start, drag.index, yValue(lane, top, h, y) - yValue(lane, top, h, drag.startY), lane.min, lane.max);
			case 'bend':
				return bendSegment(drag.start, drag.index, y - drag.startY);
			case 'draw':
				drag.drawn.set(Math.round(cycle / DRAW_GRID) * DRAW_GRID, yValue(lane, top, h, y));
				return drawInto(drag.start, [...drag.drawn].sort((a, b) => a[0] - b[0]), DRAW_TOLERANCE * (lane.max - lane.min || 1));
			default: {
				// Shift: the value moves finely and the time stays.
				const points = this.host.state.editing!.points;
				const value = event.shiftKey ? fineValue(lane, h, drag.startValue, y - drag.startY) : yValue(lane, top, h, y);
				const at = event.shiftKey ? must(points[drag.index], 'the dragged point')[0] :Math.max(0, snapCycle(cycle, snapGrid(state)));
				return movePoint(points, drag.index, [at, value]);
			}
		}
	}

	/** A press on empty space that moves draws, from where it began. */
	private startDrawing(drag: Drag): void {
		const state = this.host.state;
		drag.mode = 'draw';
		drag.drawn.set(Math.round(Math.max(0, (drag.startX + state.scrollX) / state.zoom) / DRAW_GRID) * DRAW_GRID, yValue(drag.lane, drag.top, drag.h, drag.startY));
	}

	end(): void {
		const done = this.drag;
		this.drag = undefined;
		const state = this.host.state;
		if (!done || !state.editing) return;
		// A click on empty space: a breakpoint there.
		if (done.mode === 'press' && !done.moved) {
			const cycle = Math.max(0, snapCycle((done.startX + state.scrollX) / state.zoom, snapGrid(state)));
			const { points, index } = addPoint(done.start, [cycle, yValue(done.lane, done.top, done.h, done.startY)]);
			state.editing = { key: done.key, points };
			state.selected = { key: done.key, index };
			this.lastAdded = { key: done.key, at: Date.now() };
			done.moved = true;
		}
		// The copy is kept until the host's lane comes back (`setAutomation`), so the curve does not jump back for a frame
		// and a click right after a drag works on the dragged points.
		if (done.moved) this.host.post({ type: 'automationPoints', key: done.key, points: state.editing.points });
		this.invalidate();
	}

	/** The segment whose line passes within LINE_HIT pixels of the pointer. */
	private lineAt(hit: LaneHit, x: number, y: number): number | undefined {
		const state = this.host.state;
		const points = pointsOf(state, hit.lane);
		const cycle = (x + state.scrollX) / state.zoom;
		const index = segmentAt(points, cycle);
		const value = valueAt(points, cycle);
		if (index === undefined || value === undefined) return undefined;
		return Math.abs(valueY(hit.lane, hit.top, hit.h, value) - y) <= LINE_HIT ? index : undefined;
	}

	/** Removes the breakpoint picked last. False when there is none. */
	removeSelected(): boolean {
		const state = this.host.state;
		const pick = state.selected;
		if (!pick) return false;
		const lane = state.automation.lanes.find((l) => l.key === pick.key);
		if (!lane || !pointsOf(state, lane)[pick.index]) return false;
		const points = removePoint(pointsOf(state, lane), pick.index);
		state.editing = { key: lane.key, points };
		state.selected = undefined;
		this.host.post({ type: 'automationPoints', key: lane.key, points });
		this.invalidate();
		return true;
	}

	/** A double click on a breakpoint removes it; the point the first click of it added stays. */
	removeAt(hit: LaneHit, x: number, y: number): void {
		const state = this.host.state;
		if (!editable(state, hit)) return;
		const index = pointAt(state, hit, x, y);
		const added = this.lastAdded;
		if (index === undefined || (added?.key === hit.lane.key && Date.now() - added.at < ADD_GUARD)) return;
		state.selected = { key: hit.lane.key, index };
		this.removeSelected();
	}

	/** The pointer over a lane: a hand on a breakpoint, up and down on a line, a crosshair (a point, or a drawing) elsewhere. */
	hover(event: PointerEvent, height: number): void {
		const state = this.host.state;
		const rect = this.surface.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const hit = autoAt(state, y, height, x);
		if (!hit || !editable(state, hit)) return void (this.surface.style.cursor = '');
		this.surface.style.cursor = pointAt(state, hit, x, y) !== undefined ? 'grab' : this.lineAt(hit, x, y) !== undefined ? 'ns-resize' : 'crosshair';
	}
}
