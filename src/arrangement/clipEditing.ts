// The editing of clips in the part lanes of the timeline, by Live's rules: a click picks a clip (or sets the insert marker
// on empty space), a drag moves it (Ctrl: a copy), a drag of its edge makes it longer or shorter, a double click on empty
// space draws an empty clip of one bar, Delete removes it, Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D copy, cut, paste and
// duplicate. Everything snaps to bars. Each gesture is one `clipEdit` message, written by the host as one edit
// (src/shared/clipEdit.ts). A part that is not one string or in clip form refuses, with the reason in the toolbar; a
// press on a clip of a part made by code says it at once, since its clips are drawn but read-only.
import type { Clip, Lane } from '../shared/arrangement.ts';
import { songBars } from '../shared/arrangement.ts';
import type { ClipGesture } from '../shared/clipEdit.ts';
import { pickAudio, readSamples, takeAudioDrops } from '../ui/audioFiles.ts';
import { showMenu } from '../ui/menu.ts';
import { type ClipSpot, type PaneHost } from './state.ts';
import { LANE, RULER } from './timeline.ts';

/** Pixels from a clip's edge where a press takes the edge. */
const EDGE = 6;

interface Drag {
	spot: ClipSpot;
	kind: 'move' | 'left' | 'right';
	x0: number;
	moved: boolean;
}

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

	/** Whether the clip at `x` of a lane is the one picked. */
	isPicked(lane: number | undefined, x: number): boolean {
		const pick = this.host.state.clipPick;
		const bar = this.barAt(x);
		return !!pick && pick.lane === lane && bar >= pick.start && bar < pick.start + pick.bars;
	}

	/** A press on part lane `lane`: picks the clip under the pointer and starts its drag, or sets the insert marker. */
	start(event: PointerEvent, lane: number, x: number): void {
		const state = this.host.state;
		const bar = this.barAt(x);
		const clip = this.clipAt(lane, bar);
		state.selected = undefined;
		this.focusTarget.focus();
		if (!clip) {
			state.clipPick = undefined;
			state.marker = { lane, bar: Math.max(0, Math.floor(bar)) };
			this.invalidate();
			return;
		}
		const spot = { lane, start: clip.start, bars: clip.bars };
		if (!sameSpot(state.clipPick, spot)) state.midiFile = undefined;
		state.clipPick = spot;
		state.marker = { lane, bar: clip.start + clip.bars };
		if (event.button === 0 && this.editable(lane, !!this.host.state.lanes[lane]?.generated)) {
			this.drag = { spot, kind: this.edgeOf(clip, x), x0: x, moved: false };
			this.surface.setPointerCapture(event.pointerId);
		}
		this.invalidate();
	}

	move(event: PointerEvent): void {
		const drag = this.drag;
		if (!drag) return;
		const state = this.host.state;
		const x = event.clientX - this.surface.getBoundingClientRect().left;
		if (!state.zoom || (!drag.moved && Math.abs(x - drag.x0) < 3)) return;
		drag.moved = true;
		const total = songBars(state.sections);
		const delta = Math.round((x - drag.x0) / state.zoom);
		const { lane, start, bars } = drag.spot;
		if (drag.kind === 'move') state.ghost = { lane, start: clamp(start + delta, 0, total - bars), bars };
		else if (drag.kind === 'right') state.ghost = { lane, start, bars: clamp(bars + delta, 1, total - start) };
		else {
			const from = clamp(start + delta, 0, start + bars - 1);
			state.ghost = { lane, start: from, bars: start + bars - from };
		}
		this.invalidate();
	}

	/** The end of a drag: one gesture to the host. Ctrl held at the drop makes a move a copy. */
	end(event: PointerEvent): void {
		const drag = this.drag;
		this.drag = undefined;
		const state = this.host.state;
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
		const pick = state.clipPick?.lane === lane ? state.clipPick : undefined;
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
			{ label: 'Length...', run: () => pick && this.host.post({ type: 'clipLength', chain: lane, part: state.lanes[lane]?.chain, start: pick.start, bars: pick.bars, max: songBars(state.sections) - pick.start }), disabled: !pick || !ours },
			'separator',
			{ label: 'Add a sample here...', run: () => void pickAudio().then((files) => files.length && this.addSamples({ lane, bar }, files)) },
			{ label: 'Copy as MIDI file', run: midiOut('copy'), disabled: !pick },
			{ label: 'Paste MIDI file', run: midiIn('paste') },
			{ label: 'Export as .mid...', run: midiOut('export'), disabled: !pick },
			{ label: 'Import .mid here...', run: midiIn('import') },
		]);
	}

	/** Delete, Ctrl+C, Ctrl+X, Ctrl+V and Ctrl+D on the picked clip. False for any other key, or with nothing picked. */
	key(event: KeyboardEvent): boolean {
		const state = this.host.state;
		const pick = state.clipPick;
		const ctrl = event.ctrlKey || event.metaKey;
		const key = event.key.toLowerCase();
		if (ctrl && key === 'v') return this.paste();
		if (!pick) return false;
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
		this.surface.style.cursor = !clip || !this.editable(lane, false) ? '' : this.edgeOf(clip, x) === 'move' ? 'grab' : 'ew-resize';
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
