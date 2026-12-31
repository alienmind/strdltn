// The editing of clips in the part lanes of the timeline, by Live's rules: a click sets the cursor on the nearest bar line
// and picks the clip under it, a drag of a clip's title moves it (Ctrl: a copy; over the Clips button: into a scene), a drag
// of its edge makes it longer or shorter, a drag anywhere else picks bars, Shift with a click or an arrow picks more, a
// double click on empty space draws an empty clip of one bar. Delete removes, Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D copy,
// cut, paste and duplicate, Ctrl+E splits, Ctrl+J joins, Ctrl+R renames, Ctrl+Shift+J crops. A finger has no Shift and no precise title:
// it drags the whole clip that is picked. Everything snaps to the grid, whole bars (timeKeys.ts); with Alt to one bar. Each gesture is one `clipEdit` message, written by the host as one edit
// (src/shared/clipEdit.ts). A part that is not one string or in clip form refuses, with the reason in the toolbar; a
// press on a clip of a part made by code says it at once, since its clips are drawn but read-only.
import type { Clip, Lane } from '../shared/arrangement.ts';
import { songBars } from '../shared/arrangement.ts';
import type { ClipGesture } from '../shared/clipEdit.ts';
import { clipName, NO_NAME } from '../shared/clipName.ts';
import { clipsIn, nextLine, splitsAt, wholeClips } from '../shared/clipSpan.ts';
import { pickAudio, readSamples, takeAudioDrops } from '../ui/audioFiles.ts';
import { closeMenu, showMenu } from '../ui/menu.ts';
import { isTouch } from '../ui/touch.ts';
import { nameBox } from '../ui/nameBox.ts';
import { type ClipSpot, type PaneHost } from './state.ts';
import { clearScene, overClipsButton, sceneUnder } from './sceneDrop.ts';
import { LANE, RULER, TITLE } from './timeline.ts';

/** Pixels from a clip's edge where a press takes the edge. */
const EDGE = 6;

interface Drag {
	spot: ClipSpot;
	/** `bars`: bars are picked, from the spot's start. */
	kind: 'move' | 'left' | 'right' | 'bars';
	x0: number;
	moved: boolean;
	/** The Session was asked for, to drop the clip in a scene. */
	toScenes?: boolean;
}

const MOVES: Record<string, [bars: number, lanes: number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };

export class ClipEditor {
	private drag: Drag | undefined;

	constructor(
		private readonly host: PaneHost,
		/** The timeline: it takes the pointer capture and shows the cursor. */
		private readonly surface: HTMLElement,
		/** Focused on a click, so the keys reach the keyboard handler. */
		private readonly focusTarget: HTMLElement,
		private readonly invalidate: () => void,
	) {
		takeAudioDrops(
			surface,
			(event) => this.dropPlace(event),
			(place) => {
				host.state.ghost = place?.lane === undefined ? undefined : { lane: place.lane, start: place.bar, bars: 1 };
				invalidate();
			},
			(place, files) => this.addSamples(place, files),
		);
	}

	/** The bar under a drag of files, and its lane; no lane beside the parts. */
	private dropPlace(event: DragEvent): { lane?: number; bar: number } {
		const box = this.surface.getBoundingClientRect();
		const lane = this.laneAt(event.clientY - box.top);
		const bar = clamp(Math.floor(this.barAt(event.clientX - box.left)), 0, Math.max(0, songBars(this.host.state.sections) - 1));
		return { ...(lane === undefined ? {} : { lane }), bar };
	}

	/** Audio files as a clip of the lane's part from that bar, or as parts of their own. */
	private addSamples({ lane, bar }: { lane?: number; bar: number }, files: File[]): void {
		if (!files.length) return this.host.say('Only audio files can be dropped here');
		readSamples(files).then((samples) => this.host.post({ type: 'dropSamples', samples, start: bar, ...(lane === undefined ? {} : { chain: lane }) }), (error: Error) => this.host.say(error.message));
	}

	get dragging(): boolean {
		return this.drag !== undefined;
	}

	/** The part lane under a y of the timeline, or undefined. */
	laneAt(y: number): number | undefined {
		const state = this.host.state;
		if (y < RULER) return undefined;
		const lane = Math.floor((y - RULER + state.scrollY) / LANE);
		return lane >= 0 && lane < state.tracks.length ? lane : undefined;
	}

	hasClip(lane: number | undefined, x: number): boolean {
		return lane !== undefined && !!this.clipAt(lane, this.barAt(x));
	}

	/** Whether the clip at `x` of a lane is the one picked. */
	isPicked(lane: number | undefined, x: number): boolean {
		const pick = this.host.state.clipPick;
		const bar = this.barAt(x);
		return !!pick && pick.lane === lane && bar >= pick.start && bar < pick.start + pick.bars;
	}

	/** A press on part lane `lane`: the cursor goes to the nearest bar line, the clip under the pointer is picked, and a drag may start. */
	start(event: PointerEvent, lane: number, x: number, y: number): void {
		const state = this.host.state;
		const bar = this.barAt(x);
		const clip = this.clipAt(lane, bar);
		const line = clamp(this.snap(bar, event), 0, songBars(state.sections));
		state.selected = undefined;
		this.focusTarget.focus();
		const picked = state.clipPick;
		if (event.shiftKey && (picked?.lane ?? state.marker?.lane) === lane) return this.pickTo(lane, clip ? [clip.start, clip.start + clip.bars] : [line, line]);
		// A right click on bars picked by hand is for them.
		if (event.button === 2 && picked?.range && this.isPicked(lane, x)) return;
		state.marker = { lane, bar: line };
		const spot = clip && { lane, start: clip.start, bars: clip.bars };
		if (!spot || !sameSpot(picked, spot)) state.midiFile = undefined;
		state.clipPick = spot;
		if (event.button === 0) {
			const kind = clip ? this.holdOf(event, clip, x, y) : 'bars';
			if (kind === 'bars' || this.editable(lane, !!state.lanes[lane]?.generated)) {
				this.drag = { spot: kind === 'bars' || !spot ? { lane, start: line, bars: 0 } : spot, kind, x0: x, moved: false };
				this.surface.setPointerCapture(event.pointerId);
			}
		}
		this.invalidate();
	}

	/** Shift: the bars from the picked clip or the cursor to `ends` are picked. */
	private pickTo(lane: number, ends: [number, number]): void {
		const state = this.host.state;
		const from = state.clipPick ? [state.clipPick.start, state.clipPick.start + state.clipPick.bars] : [state.marker?.bar ?? 0, state.marker?.bar ?? 0];
		const start = Math.min(...from, ...ends);
		const bars = Math.max(...from, ...ends) - start;
		state.clipPick = bars ? { lane, start, bars, range: true } : undefined;
		this.invalidate();
	}

	/** What a press takes hold of: an edge, the title (the whole clip for a finger), or the bars under it. */
	private holdOf(event: PointerEvent, clip: Clip, x: number, y: number): Drag['kind'] {
		const edge = this.edgeOf(clip, x);
		if (edge !== 'move' || event.pointerType === 'touch') return edge;
		return (y - RULER + this.host.state.scrollY) % LANE <= TITLE + 1 ? 'move' : 'bars';
	}

	move(event: PointerEvent): void {
		const drag = this.drag;
		if (!drag) return;
		const state = this.host.state;
		const x = event.clientX - this.surface.getBoundingClientRect().left;
		if (!state.zoom || (!drag.moved && Math.abs(x - drag.x0) < 3)) return;
		if (!drag.moved && event.pointerType === 'touch') closeMenu();
		drag.moved = true;
		const total = songBars(state.sections);
		const delta = this.snap((x - drag.x0) / state.zoom, event);
		const { lane, start, bars } = drag.spot;
		if (drag.kind === 'bars') return this.dragBars(lane, start, clamp(this.snap(this.barAt(x), event), 0, total));
		if (drag.kind === 'move' && this.overScenes(event, drag)) return;
		if (drag.kind === 'move') state.ghost = { lane, start: clamp(start + delta, 0, total - bars), bars };
		else if (drag.kind === 'right') state.ghost = { lane, start, bars: clamp(bars + delta, 1, total - start) };
		else {
			const from = clamp(start + delta, 0, start + bars - 1);
			state.ghost = { lane, start: from, bars: start + bars - from };
		}
		this.invalidate();
	}

	/** The grid line nearest to `bar`; the next bar line with Alt or with Snap off. */
	private snap(bar: number, event: { altKey: boolean }): number {
		const { step, snap } = this.host.state;
		const grid = snap && !event.altKey ? step : 1;
		return Math.round(bar / grid) * grid;
	}

	private dragBars(lane: number, from: number, to: number): void {
		const state = this.host.state;
		state.clipPick = from === to ? undefined : { lane, start: Math.min(from, to), bars: Math.abs(to - from), range: true };
		state.marker = { lane, bar: Math.min(from, to) };
		this.invalidate();
	}

	/** Over the Clips button the Session comes up; over a scene the clip would land there. */
	private overScenes(event: PointerEvent, drag: Drag): boolean {
		if (!drag.toScenes && this.host.state.mode === 'arrangement' && overClipsButton(event.clientX, event.clientY)) {
			drag.toScenes = true;
			this.host.post({ type: 'songKey', key: { do: 'view' } });
		}
		const scene = sceneUnder(event.clientX, event.clientY, drag.spot.lane);
		if (scene === undefined && this.host.state.mode === 'arrangement') return false;
		this.host.state.ghost = undefined;
		this.invalidate();
		return true;
	}

	/** The end of a drag onto a scene: the clip again there, as long as the scene. */
	private dropOnScene(event: PointerEvent, { lane, start, bars }: ClipSpot): boolean {
		const scene = sceneUnder(event.clientX, event.clientY, lane);
		clearScene();
		const section = scene === undefined ? undefined : this.host.state.sections[scene];
		if (section) this.host.post({ type: 'clipEdit', chain: lane, part: this.host.state.lanes[lane]?.chain, gesture: { op: 'place', start, bars, to: section.start, newBars: section.cycles }, scenes: true });
		return !!section || this.host.state.mode === 'session';
	}

	/** The end of a drag: one gesture to the host. Ctrl held at the drop makes a move a copy. */
	end(event: PointerEvent): void {
		const drag = this.drag;
		this.drag = undefined;
		const state = this.host.state;
		if (drag?.kind === 'bars') return;
		if (drag?.moved && drag.kind === 'move' && this.dropOnScene(event, drag.spot)) {
			state.ghost = undefined;
			return this.invalidate();
		}
		const ghost = state.ghost;
		if (!drag?.moved || !ghost || (ghost.start === drag.spot.start && ghost.bars === drag.spot.bars)) {
			state.ghost = undefined;
			return this.invalidate();
		}
		const { start, bars } = drag.spot;
		const gesture: ClipGesture =
			drag.kind === 'move' ? { op: 'move', start, bars, to: ghost.start, ...(event.ctrlKey || event.metaKey ? { copy: true } : {}) } : { op: 'resize', start, bars, newStart: ghost.start, newBars: ghost.bars };
		this.send(drag.spot.lane, gesture);
		state.clipPick = ghost;
		this.invalidate();
	}

	/** A double click on empty space of a part lane: an empty clip of one bar there. */
	draw(lane: number, x: number): void {
		const bar = Math.floor(this.barAt(x));
		if (bar < 0 || bar >= songBars(this.host.state.sections) || !this.editable(lane)) return;
		this.send(lane, { op: 'draw', start: bar, bars: 1 });
		this.host.state.clipPick = { lane, start: bar, bars: 1 };
	}

	/** A right click on a part lane: what the keys do, and the clip as a MIDI file. `start` has picked the clip there. */
	menu(event: MouseEvent, lane: number, x: number): void {
		const state = this.host.state;
		// A long press on empty bars picks nothing: the clip picked before is not the one under the finger.
		const pick = state.clipPick?.lane === lane && (!isTouch() || this.isPicked(lane, x)) ? state.clipPick : undefined;
		const bar = pick?.start ?? Math.max(0, Math.floor(this.barAt(x)));
		if (bar >= songBars(state.sections)) return;
		if (!pick) state.marker = { lane, bar };
		const key = (name: string) => () => void this.key(new KeyboardEvent('keydown', { key: name, ctrlKey: name !== 'Delete' }));
		const midiOut = (op: 'copy' | 'export') => () => void (pick && this.host.post({ type: 'clipMidi', op, chain: lane, start: pick.start, bars: pick.bars }));
		const midiIn = (op: 'paste' | 'import') => () => this.host.post({ type: 'clipMidi', op, chain: lane, start: bar });
		const ours = !!state.lanes[lane]?.form;
		showMenu(event.clientX, event.clientY, [
			{ label: 'Cut', run: key('x'), disabled: !pick || !ours },
			{ label: 'Copy', run: key('c'), disabled: !pick || !ours },
			{ label: 'Paste', run: key('v'), disabled: !state.clipboard || !ours },
			{ label: 'Duplicate', run: key('d'), disabled: !pick || !ours },
			{ label: 'Delete', run: key('Delete'), disabled: !pick || !ours },
			'separator',
			{ label: 'Split', run: key('e'), disabled: !ours },
			{ label: 'Join', run: key('j'), disabled: !pick?.range || !ours },
			{ label: 'Crop to the picked bars', run: () => pick && void this.crop(pick), disabled: !pick?.range || !ours },
			{ label: 'Rename', run: key('r'), disabled: !pick || !ours },
			{ label: 'Make it a clip of its own', run: () => pick && this.send(lane, { op: 'own', start: pick.start, bars: pick.bars }), disabled: !pick || !ours },
			{ label: 'Length...', run: () => pick && this.host.post({ type: 'clipLength', chain: lane, part: state.lanes[lane]?.chain, start: pick.start, bars: pick.bars, max: songBars(state.sections) - pick.start }), disabled: !pick || !ours },
			'separator',
			{ label: 'Add a sample here...', run: () => void pickAudio().then((files) => files.length && this.addSamples({ lane, bar }, files)) },
			{ label: 'Copy as MIDI file', run: midiOut('copy'), disabled: !pick },
			{ label: 'Paste MIDI file', run: midiIn('paste') },
			{ label: 'Export as .mid...', run: midiOut('export'), disabled: !pick },
			{ label: 'Import .mid here...', run: midiIn('import') },
		]);
	}

	/** The keys of the picked clip or bars, and the arrows of the cursor. False for any other key. */
	key(event: KeyboardEvent): boolean {
		const state = this.host.state;
		const pick = state.clipPick;
		const ctrl = event.ctrlKey || event.metaKey;
		const key = event.key.toLowerCase();
		if (ctrl && !event.shiftKey && !event.altKey && key === 'v') return this.paste();
		if (ctrl && key === 'e') return this.split();
		if (!event.altKey && MOVES[key]) return this.moveCursor(MOVES[key], event);
		if (!pick) return false;
		if (ctrl && event.shiftKey) return key === 'j' && this.crop(pick);
		if (ctrl && key === 'j') return this.join(pick);
		if (ctrl && key === 'r') return this.rename(pick);
		if (pick.range && ctrl && 'cxd'.includes(key)) {
			const only = this.onlyClip(pick);
			if (!only) this.host.say('Several clips are picked: Ctrl+J joins them into one, or pick one of them');
			if (!only) return true;
			state.clipPick = only;
			return this.key(event);
		}
		const span = { start: pick.start, bars: pick.bars };
		if (key === 'delete' || key === 'backspace') {
			if (this.editable(pick.lane)) this.send(pick.lane, { op: 'delete', ...span });
			state.clipPick = undefined;
		} else if (ctrl && (key === 'c' || key === 'x')) {
			// The host keeps the clip's text before a cut empties its bars, so the paste does not read them again.
			state.clipboard = pick;
			this.send(pick.lane, { op: 'copy', ...span });
			if (key === 'x' && this.editable(pick.lane)) this.send(pick.lane, { op: 'delete', ...span });
		} else if (ctrl && key === 'd') {
			if (!this.editable(pick.lane)) return true;
			this.send(pick.lane, { op: 'duplicate', ...span });
			state.clipPick = { ...pick, start: pick.start + pick.bars };
		} else return false;
		this.invalidate();
		return true;
	}

	/** The pointer over a part lane: an edge cursor on an edge, a hand on a clip of a lane that can be edited. */
	hover(event: PointerEvent): void {
		const rect = this.surface.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const lane = this.laneAt(event.clientY - rect.top);
		if (lane === undefined) return;
		const clip = this.clipAt(lane, this.barAt(x));
		const hold = clip && this.editable(lane, false) ? this.holdOf(event, clip, x, event.clientY - rect.top) : 'bars';
		this.surface.style.cursor = hold === 'bars' ? 'text' : hold === 'move' ? 'grab' : 'ew-resize';
	}

	/** The arrows: the cursor a grid line or a lane on, with Ctrl to the next edge of a clip, with Shift the bars it passes are picked. The clip it comes to is picked, as after a click. */
	private moveCursor([bars, lanes]: [number, number], { shiftKey: grow, ctrlKey, metaKey }: KeyboardEvent): boolean {
		const state = this.host.state;
		const now = state.marker;
		if (!now) return false;
		const last = songBars(state.sections);
		const edges = ctrlKey || metaKey ? (state.lanes[now.lane]?.clips ?? []).flatMap((clip) => [clip.start, clip.start + clip.bars]) : undefined;
		const bar = clamp(nextLine(now.bar, bars, state.snap ? state.step : 1, edges), 0, last);
		const lane = grow ? now.lane : clamp(now.lane + lanes, 0, state.tracks.length - 1);
		if (grow && bars) {
			const pick = state.clipPick?.lane === lane && state.clipPick.range ? state.clipPick : undefined;
			// The end that is not the cursor stays.
			const fixed = !pick ? now.bar : pick.start === now.bar ? pick.start + pick.bars : pick.start;
			state.clipPick = fixed === bar ? undefined : { lane, start: Math.min(fixed, bar), bars: Math.abs(bar - fixed), range: true };
		} else if (!grow) {
			const clip = this.clipAt(lane, bar);
			state.clipPick = clip && { lane, start: clip.start, bars: clip.bars };
		}
		state.marker = { lane, bar };
		this.host.reveal(lane, bar);
		this.invalidate();
		return true;
	}

	/** Ctrl+E: the clip under the cursor in two, or cut at both ends of the picked bars. */
	private split(): boolean {
		const state = this.host.state;
		const lane = state.clipPick?.range ? state.clipPick.lane : state.marker?.lane;
		if (lane === undefined || !this.editable(lane)) return true;
		const cuts = splitsAt(state.lanes[lane]?.clips ?? [], state.marker?.bar, state.clipPick?.range ? state.clipPick : undefined);
		if (!cuts.length) this.host.say('Click inside a clip, on the bar line where it is cut, then Ctrl+E');
		for (const at of cuts) this.send(lane, { op: 'split', at });
		// What is picked now is no clip any more.
		if (cuts.length && !state.clipPick?.range) state.clipPick = undefined;
		this.invalidate();
		return true;
	}

	/** Ctrl+J: the clips under the picked bars as one. */
	private join(pick: ClipSpot): boolean {
		if (!this.editable(pick.lane)) return true;
		const clips = this.host.state.lanes[pick.lane]?.clips ?? [];
		const span = clipsIn(clips, pick).length > 1 ? wholeClips(clips, pick) : undefined;
		if (!span) this.host.say('Pick two or more clips to join: click the first, then the last with Shift');
		else {
			this.send(pick.lane, { op: 'join', ...span });
			this.host.state.clipPick = { lane: pick.lane, ...span };
		}
		this.invalidate();
		return true;
	}

	/** Ctrl+Shift+J: the clip keeps only its picked bars. */
	private crop(pick: ClipSpot): boolean {
		if (!this.editable(pick.lane)) return true;
		const clip = this.onlyClip(pick);
		if (!clip || !pick.range) this.host.say('Pick some bars of one clip: Ctrl+Shift+J keeps only those');
		else {
			const newStart = Math.max(clip.start, pick.start);
			const newBars = Math.min(clip.start + clip.bars, pick.start + pick.bars) - newStart;
			this.send(pick.lane, { op: 'resize', start: clip.start, bars: clip.bars, newStart, newBars });
			this.host.state.clipPick = { lane: pick.lane, start: newStart, bars: newBars };
		}
		this.invalidate();
		return true;
	}

	/** Ctrl+R: the name of the clip, typed in its title. */
	private rename(pick: ClipSpot): boolean {
		const state = this.host.state;
		const { lane } = pick;
		const clip = clipsIn(state.lanes[lane]?.clips ?? [], pick)[0];
		if (!clip || !this.editable(lane)) return true;
		const place = { left: clip.start * state.zoom - state.scrollX, top: RULER + lane * LANE - state.scrollY, width: Math.min(160, clip.bars * state.zoom) };
		nameBox(this.surface, place, clip.key ?? '', (text) => {
			const to = clipName(text);
			if (!to) this.host.say(NO_NAME);
			// A part of one plain string has a clip with a name from this edit on: the host knows which.
			else this.send(lane, { op: 'rename', key: clip.key ?? '', to, start: clip.start, bars: clip.bars });
			return !!to;
		});
		return true;
	}

	/** The one clip under picked bars. */
	private onlyClip({ lane, start, bars }: ClipSpot): ClipSpot | undefined {
		const [clip, more] = clipsIn(this.host.state.lanes[lane]?.clips ?? [], { start, bars });
		return clip && !more ? { lane, start: clip.start, bars: clip.bars } : undefined;
	}

	/** Ctrl+V: the copied clip at the insert marker, which then moves to the pasted clip's end. */
	private paste(): boolean {
		const state = this.host.state;
		const from = state.clipboard;
		const marker = state.marker;
		if (!from || !marker) return false;
		if (!this.editable(marker.lane)) return true;
		this.send(marker.lane, { op: 'paste', to: marker.bar });
		state.clipPick = { lane: marker.lane, start: marker.bar, bars: from.bars };
		state.marker = { lane: marker.lane, bar: marker.bar + from.bars };
		this.invalidate();
		return true;
	}

	private send(lane: number, gesture: ClipGesture): void {
		this.host.post({ type: 'clipEdit', chain: lane, part: this.host.state.lanes[lane]?.chain, gesture });
	}

	/** Whether a lane's clips can be written; `say`: tell why not in the toolbar. */
	private editable(lane: number, say = true): boolean {
		const target: Lane | undefined = this.host.state.lanes[lane];
		if (target?.form) return true;
		const why = target?.reason ?? 'its clips cannot be edited';
		if (say) this.host.say(`${this.host.state.tracks[lane]?.name ?? 'This part'}: ${why}${target?.generated ? '. Its clips are read-only: double click one to go to the code' : ''}`);
		return false;
	}

	/** The bar under x; -1, before every bar, until the timeline has a zoom (a zoom of 0 would give NaN). */
	private barAt(x: number): number {
		const state = this.host.state;
		return state.zoom ? (x + state.scrollX) / state.zoom : -1;
	}

	private clipAt(lane: number, bar: number): Clip | undefined {
		return this.host.state.lanes[lane]?.clips.find((c) => bar >= c.start && bar < c.start + c.bars);
	}

	private edgeOf(clip: Clip, x: number): Drag['kind'] {
		const state = this.host.state;
		const left = clip.start * state.zoom - state.scrollX;
		const right = left + clip.bars * state.zoom;
		if (right - left > 3 * EDGE && x >= right - EDGE) return 'right';
		if (right - left > 3 * EDGE && x <= left + EDGE) return 'left';
		return 'move';
	}
}

const sameSpot = (a: ClipSpot | undefined, b: ClipSpot) => a?.lane === b.lane && a.start === b.start && a.bars === b.bars;

function clamp(value: number, low: number, high: number): number {
	return Math.max(low, Math.min(high, value));
}
