// The state of one Arrangement panel (panel.ts), shared by reference with its timeline (pane.ts) and its automation
// editing (editing.ts), and the geometry of the automation lanes read from it. Each panel makes its own with
// newArrangementState, so two panels in one page do not share anything.
import type { ArrangementMode, ArrangementTrack, FromArrangement, Lane, LoopBrace } from '../shared/arrangement.ts';
import type { ArrangementSaved, AutoShow } from '../shared/arrangementSaved.ts';
import { type AutomationLaneView, type AutomationView, clampValue, type Point, valueAt } from '../shared/automation.ts';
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
	clock: { cycle: number; cps: number; at: number; lands?: number } | undefined;
	queued: { section: number; at: number } | undefined;
	/** The scene that stays, until Back to Arrangement. */
	held: number | undefined;
	loop: LoopBrace | undefined;
	/** The brace was clicked: the arrows move it. */
	loopPicked: boolean;
	/** Where the song stopped last, for Shift+Space. */
	stoppedAt: number | undefined;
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
	/** The grid the clips and the cursor move on, in bars. */
	step: number;
	folded: Set<string>;
	autoShow: AutoShow;
	/** The breakpoint picked last (Delete removes it), and the lane being dragged, drawn from this copy until mouse-up. */
	selected: { key: string; index: number } | undefined;
	editing: { key: string; points: Point[] } | undefined;
	/** The clip or the span of bars picked last in a part lane (lane = part index), what the keys act on. */
	clipPick: ClipSpot | undefined;
	/** The cursor, on a bar line: where Ctrl+V pastes and Ctrl+E cuts. */
	marker: { lane: number; bar: number } | undefined;
	/** Where a clip being dragged would land, drawn until the host's next model. */
	ghost: ClipSpot | undefined;
	/** The clip copied last: its part and its bars. The host keeps its text (`copyClip`), which a paste puts in. */
	clipboard: ClipSpot | undefined;
	/** The picked clip as a .mid file, for a drag out of the page (midiDrag.ts). */
	midiFile: { name: string; data: string } | undefined;
}

/** A clip of a part lane: the lane (the part's index) and its bars. */
export interface ClipSpot {
	lane: number;
	start: number;
	bars: number;
	/** Bars picked by hand: they may hold several clips, a part of one, or none. */
	range?: boolean;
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
		held: undefined,
		loop: undefined,
		loopPicked: false,
		stoppedAt: undefined,
		launches: new Map(),
		automation: { lanes: [], armed: false, recording: false, overridden: false },
		zoom: saved.zoom ?? 0,
		scrollX: 0,
		scrollY: 0,
		follow: saved.follow,
		zoomedByHand: saved.zoom !== undefined,
		snap: saved.snap,
		step: 1,
		folded: new Set(saved.folded),
		autoShow: saved.autoShow,
		selected: undefined,
		editing: undefined,
		clipPick: undefined,
		marker: undefined,
		ghost: undefined,
		clipboard: undefined,
		midiFile: undefined,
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
	/** Scrolls the timeline so a bar of a part lane is in sight. */
	reveal(lane: number, bar: number): void;
}

/** The song's position in cycles now, from the last clock and its tempo. */
export function songNow(state: ArrangementState): number | undefined {
	if (!state.playing || !state.clock) return undefined;
	return state.clock.cycle + ((Date.now() - state.clock.at) / 1000) * state.clock.cps;
}

export const autoHeight = (state: ArrangementState, lane: AutomationLaneView) => (state.folded.has(lane.key) ? AUTO_FOLDED : AUTO);

/** Where an automation lane is drawn, from the top of the part lanes: its own lane below the parts, or its part's row. */
export interface AutoBox {
	top: number;
	h: number;
	onPart: boolean;
}

/**
 * Where each automation lane is drawn, by `autoShow`: in lanes of their own below the parts, over the row of their part
 * (a lane of no part, a global slider, keeps its own lane), or nowhere (undefined).
 */
export function autoBoxes(state: ArrangementState): (AutoBox | undefined)[] {
	let top = state.tracks.length * LANE;
	return state.automation.lanes.map((lane) => {
		if (state.autoShow === 'off') return undefined;
		if (state.autoShow === 'parts' && lane.chain !== undefined && lane.chain < state.tracks.length) return { top: lane.chain * LANE, h: LANE, onPart: true };
		const box = { top, h: autoHeight(state, lane), onPart: false };
		top += box.h;
		return box;
	});
}

export const contentHeight = (state: ArrangementState) => state.tracks.length * LANE + autoBoxes(state).reduce((sum, box) => sum + (box && !box.onPart ? box.h : 0), 0);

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
	/** Drawn over its part's row: never folded there. */
	onPart: boolean;
}

/** The lane can be edited where it is drawn: over a part, or in its own lane while that is open. */
export const editable = (state: ArrangementState, hit: LaneHit) => hit.onPart || !state.folded.has(hit.lane.key);

/**
 * The automation lane under (x, y) of a timeline `height` pixels high, with its top in canvas pixels. Over a part's row
 * with several lanes, the one whose line passes nearest the pointer.
 */
export function autoAt(state: ArrangementState, y: number, height: number, x?: number): LaneHit | undefined {
	if (y < RULER || y >= height - OVERVIEW) return undefined;
	const hits = autoBoxes(state).flatMap((box, i) => {
		const lane = state.automation.lanes[i];
		if (!box || !lane) return [];
		const top = RULER + box.top - state.scrollY;
		return y >= top && y < top + box.h ? [{ lane, top, h: box.h, onPart: box.onPart }] : [];
	});
	if (hits.length <= 1 || x === undefined) return hits[0];
	const cycle = (x + state.scrollX) / state.zoom;
	const distance = (hit: LaneHit) => Math.abs(valueY(hit.lane, hit.top, hit.h, valueAt(pointsOf(state, hit.lane), cycle) ?? hit.lane.min) - y);
	return hits.reduce((best, hit) => (distance(hit) < distance(best) ? hit : best));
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
