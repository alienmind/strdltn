// The editing of automation breakpoints on the timeline, by Live's rules: a click on empty space adds a point, a drag
// moves one, a double click or Delete removes it, Shift moves the value finely. The file is written once per gesture,
// on mouse-up. The pane (pane.ts) routes the pointer here; the points being dragged live in the panel's state.
import { addPoint, movePoint, removePoint, snapCycle } from '../shared/automation.ts';
import { autoAt, fineValue, type LaneHit, type PaneHost, pointAt, pointsOf, snapGrid, yValue } from './state.ts';

interface Drag extends LaneHit {
	key: string;
	index: number;
	startY: number;
	startValue: number;
	startX: number;
	moved: boolean;
}

/** A double click within this many milliseconds of the click that added a point does not remove it. */
const ADD_GUARD = 600;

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

	/** A press on a lane: picks the breakpoint under the pointer, or adds one there. */
	start(event: PointerEvent, hit: LaneHit, x: number, y: number): void {
		const state = this.host.state;
		const { lane, top, h } = hit;
		let index = pointAt(state, hit, x, y);
		let points = pointsOf(state, lane);
		let added = false;
		if (index === undefined) {
			const cycle = Math.max(0, snapCycle((x + state.scrollX) / state.zoom, snapGrid(state)));
			({ points, index } = addPoint(points, [cycle, yValue(lane, top, h, y)]));
			added = true;
			this.lastAdded = { key: lane.key, at: Date.now() };
		}
		state.editing = { key: lane.key, points };
		state.selected = { key: lane.key, index };
		this.drag = { key: lane.key, lane, top, h, index, startY: y, startValue: points[index][1], startX: x, moved: added };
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
		// Shift: the value moves finely and the time stays.
		const value = event.shiftKey ? fineValue(drag.lane, drag.h, drag.startValue, y - drag.startY) : yValue(drag.lane, drag.top, drag.h, y);
		const cycle = event.shiftKey ? state.editing.points[drag.index][0] : Math.max(0, snapCycle((x + state.scrollX) / state.zoom, snapGrid(state)));
		state.editing = { key: drag.key, points: movePoint(state.editing.points, drag.index, [cycle, value]) };
		this.invalidate();
	}

	end(): void {
		const done = this.drag;
		this.drag = undefined;
		const editing = this.host.state.editing;
		if (!done || !editing) return;
		// The copy is kept until the host's lane comes back (`setAutomation`), so the curve does not jump back for a frame
		// and a click right after a drag works on the dragged points.
		if (done.moved) this.host.post({ type: 'automationPoints', key: done.key, points: editing.points });
		this.invalidate();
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
		if (state.folded.has(hit.lane.key)) return;
		const index = pointAt(state, hit, x, y);
		const added = this.lastAdded;
		if (index === undefined || (added?.key === hit.lane.key && Date.now() - added.at < ADD_GUARD)) return;
		state.selected = { key: hit.lane.key, index };
		this.removeSelected();
	}

	/** The pointer over a lane: a hand on a breakpoint, a crosshair on empty space. */
	hover(event: PointerEvent, height: number): void {
		const state = this.host.state;
		const rect = this.surface.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		const hit = autoAt(state, y, height);
		this.surface.style.cursor = !hit || state.folded.has(hit.lane.key) ? '' : pointAt(state, hit, x, y) !== undefined ? 'grab' : 'crosshair';
	}
}
