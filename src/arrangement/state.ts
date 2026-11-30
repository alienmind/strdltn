// The state of one Arrangement panel (panel.ts), shared by reference with its timeline (pane.ts) and its automation
// editing (editing.ts), and the geometry of the automation lanes read from it. Each panel makes its own with
// newArrangementState, so two panels in one page do not share anything.
import type { ArrangementMode, ArrangementTrack, FromArrangement, Lane } from '../shared/arrangement.ts';
import type { ArrangementSaved } from '../shared/arrangementSaved.ts';
import { type AutomationLaneView, type AutomationView, clampValue, type Point } from '../shared/automation.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import { HIT, LANE, OVERVIEW, RULER } from './timeline.ts';

/** An automation lane, open and folded (name and LED in one row, the curve thin). */
const AUTO = 48;
const AUTO_FOLDED = 20;
/** Room above and below a curve inside its lane. */
const PAD = 5;

export interface ArrangementState {
	mode: ArrangementMode;
	song: string | undefined;
	tracks: ArrangementTrack[];
	sections: ArrangementSection[];
	lanes: Lane[];
	sampled: boolean;
	stale: boolean;
	playing: boolean;
	clock: { cycle: number; cps: number; at: number } | undefined;
	queued: { section: number; at: number } | undefined;
	/** The parts launched by hand from the grid, by column. */
	launches: Map<number, ClipLaunchView>;
	automation: AutomationView;
	/** Pixels per bar, and the first pixel shown (horizontal) and the first lane pixel shown (vertical). */
	zoom: number;
	scrollX: number;
	scrollY: number;
	follow: boolean;
	/** Zoomed by hand (or saved): a new song does not fit itself to the width then. */
	zoomedByHand: boolean;
	snap: boolean;
	folded: Set<string>;
	/** The breakpoint picked last (Delete removes it), and the lane being dragged, drawn from this copy until mouse-up. */
	selected: { key: string; index: number } | undefined;
	editing: { key: string; points: Point[] } | undefined;
	/** The clip picked last in a part lane (lane = part index), what Delete, Ctrl+C, Ctrl+X and Ctrl+D act on. */
	clipPick: ClipSpot | undefined;
	/** The insert marker: where Ctrl+V pastes. */
	marker: { lane: number; bar: number } | undefined;
	/** Where a clip being dragged would land, drawn until the host's next model. */
	ghost: ClipSpot | undefined;
	/** The clip copied last: its part and its bars, read again from the code when it is pasted. */
	clipboard: ClipSpot | undefined;
}

/** A clip of a part lane: the lane (the part's index) and its bars. */
export interface ClipSpot {
	lane: number;
	start: number;
	bars: number;
}

export function newArrangementState(mode: ArrangementMode, saved: ArrangementSaved): ArrangementState {
	return {
		mode,
		song: undefined,
		tracks: [],
		sections: [],
		lanes: [],
		sampled: false,
		stale: false,
		playing: false,
		clock: undefined,
		queued: undefined,
		launches: new Map(),
		automation: { lanes: [], armed: false, recording: false, overridden: false },
		zoom: saved.zoom ?? 0,
		scrollX: 0,
		scrollY: 0,
		follow: saved.follow,
		zoomedByHand: saved.zoom !== undefined,
		snap: saved.snap,
		folded: new Set(saved.folded),
		selected: undefined,
		editing: undefined,
		clipPick: undefined,
		marker: undefined,
		ghost: undefined,
		clipboard: undefined,
	};
}

/** What the timeline and the editing of its lanes need from the panel. */
export interface PaneHost {
	readonly state: ArrangementState;
	post(message: FromArrangement): void;
	/** Saves the view state for the next start. */
	keep(): void;
	/** Shows the song's position in the toolbar. */
	readout(position: number | undefined): void;
	/** Shows a line in the toolbar for a moment: why a gesture was not done. */
	say(text: string): void;
}

/** The song's position in cycles now, from the last clock and its tempo. */
export function songNow(state: ArrangementState): number | undefined {
	if (!state.playing || !state.clock) return undefined;
	return state.clock.cycle + ((Date.now() - state.clock.at) / 1000) * state.clock.cps;
}

export const autoHeight = (state: ArrangementState, lane: AutomationLaneView) => (state.folded.has(lane.key) ? AUTO_FOLDED : AUTO);

/** Where each automation lane starts, from the top of the lanes, below the parts. */
export function autoTops(state: ArrangementState): number[] {
	let top = state.tracks.length * LANE;
	return state.automation.lanes.map((lane) => {
		const at = top;
		top += autoHeight(state, lane);
		return at;
	});
}

export const contentHeight = (state: ArrangementState) => state.tracks.length * LANE + state.automation.lanes.reduce((sum, lane) => sum + autoHeight(state, lane), 0);

/** The points of a lane as drawn: the copy being dragged, else the host's. */
export const pointsOf = (state: ArrangementState, lane: AutomationLaneView) => (state.editing?.key === lane.key ? state.editing.points : lane.points);

export function valueY(lane: AutomationLaneView, top: number, h: number, value: number): number {
	const span = lane.max - lane.min || 1;
	return top + PAD + (1 - (value - lane.min) / span) * (h - 2 * PAD);
}

export function yValue(lane: AutomationLaneView, top: number, h: number, y: number): number {
	const span = lane.max - lane.min || 1;
	return clampValue(lane.min + (1 - (y - top - PAD) / Math.max(1, h - 2 * PAD)) * span, lane.min, lane.max);
}

/** The value a pointer move of `dy` pixels gives with Shift: a tenth of the lane's range per lane height. */
export function fineValue(lane: AutomationLaneView, h: number, start: number, dy: number): number {
	const span = lane.max - lane.min || 1;
	return clampValue(start - (dy / Math.max(1, h - 2 * PAD)) * span * 0.1, lane.min, lane.max);
}

/** A beat when the grid draws beats, else a bar. */
export const snapGrid = (state: ArrangementState) => (state.snap ? (state.zoom >= 24 ? 0.25 : 1) : undefined);

export interface LaneHit {
	lane: AutomationLaneView;
	top: number;
	h: number;
}

/** The automation lane under a y of a timeline `height` pixels high, with its top in canvas pixels. */
export function autoAt(state: ArrangementState, y: number, height: number): LaneHit | undefined {
	if (y < RULER || y >= height - OVERVIEW) return undefined;
	const tops = autoTops(state);
	for (let i = 0; i < state.automation.lanes.length; i++) {
		const lane = state.automation.lanes[i];
		const top = RULER + tops[i] - state.scrollY;
		const h = autoHeight(state, lane);
		if (y >= top && y < top + h) return { lane, top, h };
	}
	return undefined;
}

/** The breakpoint of a lane within HIT pixels of (x, y). */
export function pointAt(state: ArrangementState, hit: LaneHit, x: number, y: number): number | undefined {
	let best: number | undefined;
	let bestDistance = HIT;
	pointsOf(state, hit.lane).forEach(([cycle, value], i) => {
		const distance = Math.hypot(cycle * state.zoom - state.scrollX - x, valueY(hit.lane, hit.top, hit.h, value) - y);
		if (distance <= bestDistance) {
			best = i;
			bestDistance = distance;
		}
	});
	return best;
}
