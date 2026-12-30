// The timeline of the song tab's Arrangement mode: part headers (DOM) beside one canvas with the ruler, the lanes and the overview,
// and the tools that go with it (zoom, follow, snap, the automation lanes). The canvas is redrawn on each animation
// frame while the song plays, from a second canvas that holds everything but the playhead. Every listener is on an
// element of the pane, so dispose only has to stop the frame, the resize observer and the theme poll.
import { clampScroll, clampZoom, fitZoom, songBars, songPosition, zoomAround } from '../shared/arrangement.ts';
import type { AutomationLaneView } from '../shared/automation.ts';
import { fitCanvas, pixelRatio, themeColors } from '../ui/canvas.ts';
import { el } from '../ui/dom.ts';
import { ClipEditor } from './clipEditing.ts';
import { midiChip } from './midiDrag.ts';
import { AutomationEditor } from './editing.ts';
import { autoAt, autoBoxes, autoHeight, contentHeight, editable, type PaneHost, pointsOf, songNow, valueY } from './state.ts';
import { RulerHand } from './rulerHand.ts';
import { TimeKeys } from './timeKeys.ts';
import { TouchPan } from './touchPan.ts';
import { drawLayer, drawPlayhead, LANE, NUMBERS, OVERVIEW, RULER, type TimelineView } from './timeline.ts';
import type { AutoShow } from '../shared/arrangementSaved.ts';

/** The three ways automation shows, as the toolbar names them. */
const AUTO_SHOW_LABELS: Record<AutoShow, [string, string]> = {
	lanes: ['Lanes', 'Automation in lanes of its own under the parts'],
	parts: ['On parts', 'Automation drawn over its part, as Live does: edit it there (a click on a clip row edits the curve)'],
	off: ['Hide', 'Automation hidden: only the parts and their clips'],
};

const PROBES = ['bg', 'raised', 'fg', 'dim', 'bar', 'beat', 'shade', 'section', 'section-fg', 'play', 'warn', 'focus', 'border', 'rec', 'editor'] as const;

export class TimelinePane {
	/** The pane's tools, for the panel's toolbar. */
	readonly tools = el('span', 'arrangement-tools');
	readonly root = el('div', 'arrangement');
	private readonly snapButton: HTMLButtonElement;
	/** How automation shows: Lanes, On parts, Off. */
	private readonly autoButtons: HTMLButtonElement[];
	private readonly followButton: HTMLButtonElement;
	private readonly headInner: HTMLElement;
	private readonly timeline: HTMLElement;
	private readonly canvas = el('canvas');
	private readonly ctx: CanvasRenderingContext2D;
	/** Everything but the playhead, drawn again only when something changed. */
	private readonly layer = el('canvas');
	private readonly layerCtx: CanvasRenderingContext2D;
	private readonly theme: { readonly current: Record<(typeof PROBES)[number], string>; stop(): void };
	private readonly editor: AutomationEditor;
	private readonly clips: ClipEditor;
	private readonly ruler: RulerHand;
	private readonly time: TimeKeys;
	/** The zooms before Z, for X. */
	private readonly zooms: { zoom: number; scrollX: number }[] = [];
	private lastAuto: AutoShow = 'lanes';
	private readonly resize: ResizeObserver;
	private overviewDrag = false;
	private readonly touch = new TouchPan({
		holds: (event) => this.holdsPicked(event),
		scroll: (dx, dy) => this.scrollBy(dx, dy),
		zoom: (factor, x) => this.zoomBy(factor, x - this.timeline.getBoundingClientRect().left),
		tap: (event) => {
			this.onPointerDown(event);
			this.release(event);
		},
		lift: (event) => {
			const box = this.timeline.getBoundingClientRect();
			const [x, y] = [event.clientX - box.left, event.clientY - box.top];
			if (y < RULER || y >= this.height - OVERVIEW || autoAt(this.host.state, y, this.height, x) || !this.clips.hasClip(this.clips.laneAt(y), x)) return false;
			this.onPointerDown(event);
			return this.clips.dragging;
		},
	});
	private layerDirty = true;
	/** A bar to scroll to at the next draw, when the timeline has its width. */
	private wantedBar?: number;
	/** A section picked by name is in sight: Follow waits until the playhead comes into view, or the song stops. */
	private parked = false;
	private frame = 0;

	constructor(
		private readonly host: PaneHost,
		/** The panel's element: it holds the color probes and gives the canvas its font. */
		private readonly panel: HTMLElement,
	) {
		// Each group of the toolbar says what it is about: a name, its buttons, a bar between groups.
		let into: HTMLElement = this.tools;
		const group = (name: string, title: string, segmented = false) => {
			if (this.tools.childElementCount) this.tools.appendChild(el('span', 'tool-sep'));
			this.tools.appendChild(el('span', 'tool-label', name)).title = title;
			into = segmented ? this.tools.appendChild(el('span', 'segmented')) : this.tools;
		};
		const tool = (text: string, title: string, onClick: () => void) => {
			const button = into.appendChild(el('button', 'tool', text));
			button.title = title;
			button.addEventListener('click', onClick);
			return button;
		};
		group('Automation', 'Where the automation curves are drawn', true);
		this.autoButtons = (['lanes', 'parts', 'off'] as const).map((show) => {
			const button = tool(AUTO_SHOW_LABELS[show][0], AUTO_SHOW_LABELS[show][1], () => this.setAutoShow(show));
			button.dataset.show = show;
			return button;
		});
		group('Grid', 'How breakpoints and clips land on the timeline');
		this.snapButton = tool('Snap', 'Snap automation breakpoints to the grid: a beat when beats show, else a bar', () => this.setSnap(!host.state.snap));
		group('Clip', 'The clip picked in the timeline');
		into.appendChild(midiChip(host));
		group('View', 'What the timeline shows');
		this.followButton = tool('Follow', 'Keep the playhead in sight while the song plays (F)', () => this.setFollow(!host.state.follow));
		tool('-', 'Zoom out (-, or Ctrl+wheel)', () => this.zoomBy(1 / 1.5));
		tool('+', 'Zoom in (+, or Ctrl+wheel)', () => this.zoomBy(1.5));
		tool('Fit', 'Show the whole song (W)', () => this.fit(true));

		this.root.tabIndex = 0;
		const heads = this.root.appendChild(el('div', 'heads'));
		heads.appendChild(el('div', 'corner', 'Bars')).style.height = `${RULER}px`;
		this.headInner = heads.appendChild(el('div', 'head-list')).appendChild(el('div', 'head-inner'));
		this.timeline = this.root.appendChild(el('div', 'timeline'));
		this.timeline.appendChild(this.canvas);
		this.ctx = context(this.canvas);
		this.layerCtx = context(this.layer);
		this.theme = themeColors(PROBES, panel, () => this.invalidate());
		this.editor = new AutomationEditor(host, this.timeline, this.root, () => this.invalidate());
		this.clips = new ClipEditor(host, this.timeline, this.root, () => this.invalidate());
		this.ruler = new RulerHand(host, { scrollBy: (dx, dy) => this.scrollBy(dx, dy), zoomBy: (factor, anchor) => this.zoomBy(factor, anchor), invalidate: () => this.invalidate() });
		this.time = this.timeKeys();
		this.listen();
		this.resize = new ResizeObserver(() => {
			if (!host.state.zoomedByHand) this.fit();
			this.invalidate();
		});
		this.resize.observe(this.timeline);
		this.setFollow(host.state.follow);
		this.setSnap(host.state.snap);
		this.setAutoShow(host.state.autoShow);
	}

	private timeKeys(): TimeKeys {
		const { state } = this.host;
		return new TimeKeys(this.host, {
			fit: () => this.fit(true),
			showBars: (start, bars) => this.showBars(start, bars),
			zoomBack: () => this.zoomBack(),
			toggleFollow: () => this.setFollow(!state.follow),
			toggleSnap: () => this.setSnap(!state.snap),
			toggleAutomation: () => this.setAutoShow(state.autoShow === 'off' ? this.lastAuto : 'off'),
			playhead: () => this.playhead(),
			invalidate: () => this.invalidate(),
		});
	}

	get width(): number {
		return this.timeline.clientWidth;
	}

	get height(): number {
		return this.timeline.clientHeight;
	}

	/** A slider moved by hand turned a lane off: Re-enable in Music Controls is lit. */
	get reenable(): boolean {
		return this.host.state.automation.overridden;
	}

	/** A drag of a breakpoint is in progress: its copy of the points stays until mouse-up. */
	get dragging(): boolean {
		return this.editor.dragging;
	}

	/** A clip of a part lane is being dragged. */
	get draggingClip(): boolean {
		return this.clips.dragging;
	}

	/** The headers and the canvas again, after the song or the automation changed. */
	render(): void {
		if (this.host.state.mode !== 'arrangement') return;
		this.drawHeads();
		this.invalidate();
	}

	invalidate(): void {
		this.layerDirty = true;
		this.schedule();
	}

	schedule(): void {
		if (!this.frame) this.frame = requestAnimationFrame(() => this.paint());
	}

	dispose(): void {
		cancelAnimationFrame(this.frame);
		this.frame = -1;
		this.resize.disconnect();
		this.theme.stop();
	}

	private setFollow(on: boolean): void {
		this.host.state.follow = on;
		this.parked = false;
		this.followButton.classList.toggle('on', on);
		this.host.keep();
		this.invalidate();
	}

	private setAutoShow(show: AutoShow): void {
		const state = this.host.state;
		if (show !== 'off') this.lastAuto = show;
		state.autoShow = show;
		for (const button of this.autoButtons) button.classList.toggle('on', button.dataset.show === show);
		state.scrollY = Math.min(state.scrollY, Math.max(0, contentHeight(state) - Math.max(0, this.height - RULER - OVERVIEW)));
		this.host.keep();
		this.render();
	}

	private setSnap(on: boolean): void {
		this.host.state.snap = on;
		this.snapButton.classList.toggle('on', on);
		this.host.keep();
	}

	/** A section picked elsewhere: its bar at the left, once the timeline has its width and zoom. */
	showBar(bar: number): void {
		this.wantedBar = bar;
		this.invalidate();
	}

	private fit(byHand = false): void {
		const state = this.host.state;
		state.zoom = fitZoom(this.width - 8, songBars(state.sections));
		state.scrollX = 0;
		if (byHand) state.zoomedByHand = false;
		this.host.keep();
		this.invalidate();
	}

	/** Z: these bars over the whole width. */
	private showBars(start: number, bars: number): void {
		const state = this.host.state;
		this.zooms.push({ zoom: state.zoom, scrollX: state.scrollX });
		this.zoomTo(clampZoom((this.width - 16) / bars), (zoom) => start * zoom - 8);
	}

	private zoomBack(): void {
		const last = this.zooms.pop();
		if (last) this.zoomTo(last.zoom, () => last.scrollX);
		else this.fit(true);
	}

	private zoomTo(zoom: number, scroll: (zoom: number) => number): void {
		const state = this.host.state;
		state.zoom = zoom;
		state.scrollX = clampScroll(scroll(zoom), zoom, songBars(state.sections), this.width);
		state.zoomedByHand = true;
		this.host.keep();
		this.invalidate();
	}

	private zoomBy(factor: number, anchor = this.width / 2): void {
		const state = this.host.state;
		const [before, scrollX] = [state.zoom, state.scrollX];
		this.zoomTo(clampZoom(before * factor), (next) => zoomAround(scrollX, before, next, anchor));
	}

	private scrollBy(dx: number, dy: number): void {
		const state = this.host.state;
		state.scrollX = clampScroll(state.scrollX + dx, state.zoom, songBars(state.sections), this.width);
		const maxY = Math.max(0, contentHeight(state) - Math.max(0, this.height - RULER - OVERVIEW));
		state.scrollY = Math.min(maxY, Math.max(0, state.scrollY + dy));
		this.invalidate();
	}

	/** The cursor went to a bar of a part lane by a key: it stays in sight. */
	reveal(lane: number, bar: number): void {
		const state = this.host.state;
		const x = bar * state.zoom - state.scrollX;
		const y = lane * LANE - state.scrollY;
		const room = this.height - RULER - OVERVIEW - LANE;
		this.scrollBy(x < 0 ? x - 20 : x > this.width - 20 ? x - this.width / 2 : 0, y < 0 ? y : y > room ? y - room : 0);
	}

	private overviewTo(x: number): void {
		const state = this.host.state;
		const bars = songBars(state.sections);
		if (!bars) return;
		const scale = this.width / bars;
		const visible = this.width / state.zoom;
		state.scrollX = clampScroll((x / scale - visible / 2) * state.zoom, state.zoom, bars, this.width);
		this.invalidate();
	}

	private listen(): void {
		const timeline = this.timeline;
		timeline.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
		timeline.addEventListener('pointerdown', (event) => this.touch.down(event) || this.onPointerDown(event));
		timeline.addEventListener('pointermove', (event) => {
			if (this.touch.move(event)) return;
			const box = timeline.getBoundingClientRect();
			if (this.overviewDrag) this.overviewTo(event.clientX - box.left);
			else if (this.ruler.dragging) this.ruler.move(event.clientX - box.left, event.clientY - box.top);
			else if (this.editor.dragging) this.editor.move(event);
			else if (this.clips.dragging) this.clips.move(event);
			else {
				this.editor.hover(event, this.height);
				this.clips.hover(event);
			}
		});
		timeline.addEventListener('pointerup', (event) => this.touch.up(event) || this.release(event));
		timeline.addEventListener('pointercancel', (event) => this.touch.up(event, true) || this.editor.end());
		timeline.addEventListener('contextmenu', (event) => this.onContextMenu(event));
		timeline.addEventListener('dblclick', (event) => this.onDoubleClick(event));
		this.root.addEventListener('keydown', (event) => this.onKey(event));
	}

	private release(event: PointerEvent): void {
		this.overviewDrag = false;
		this.ruler.end();
		this.editor.end();
		this.clips.end(event);
	}

	/** Whether a finger is on the overview, the clip that is picked or the lane of the point that is picked. */
	private holdsPicked(event: PointerEvent): boolean {
		const { state } = this.host;
		const rect = this.timeline.getBoundingClientRect();
		const [x, y] = [event.clientX - rect.left, event.clientY - rect.top];
		if (y < RULER) return false;
		if (y >= this.height - OVERVIEW) return true;
		const hit = autoAt(state, y, this.height, x);
		if (hit) return state.selected?.key === hit.lane.key;
		return this.clips.isPicked(this.clips.laneAt(y), x);
	}

	private onWheel(event: WheelEvent): void {
		event.preventDefault();
		const x = event.clientX - this.timeline.getBoundingClientRect().left;
		if (event.ctrlKey || event.metaKey) return this.zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15, x);
		if (event.shiftKey) return this.scrollBy(event.deltaY + event.deltaX, 0);
		this.scrollBy(event.deltaX, event.deltaY);
	}

	/** A press on the ruler, the overview, an automation lane or a part. */
	private onPointerDown(event: PointerEvent): void {
		const state = this.host.state;
		const rect = this.timeline.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		state.loopPicked = false;
		if (y < RULER) {
			this.root.focus();
			if (event.button !== 0) return;
			if (event.pointerType !== 'touch') this.timeline.setPointerCapture(event.pointerId);
			return this.ruler.start(x, y);
		}
		if (y >= this.height - OVERVIEW) {
			this.overviewDrag = true;
			this.timeline.setPointerCapture(event.pointerId);
			this.overviewTo(x);
			return;
		}
		const hit = autoAt(state, y, this.height, x);
		if (hit && state.zoom && editable(state, hit) && event.button === 0) {
			state.clipPick = undefined;
			return this.editor.start(event, hit, x, y);
		}
		const lane = hit ? undefined : this.clips.laneAt(y);
		if (lane !== undefined && state.zoom) this.clips.start(event, lane, x, y);
	}

	private onContextMenu(event: MouseEvent): void {
		event.preventDefault();
		const rect = this.timeline.getBoundingClientRect();
		const [x, y] = [event.clientX - rect.left, event.clientY - rect.top];
		if (y >= this.height - OVERVIEW || !this.host.state.zoom || autoAt(this.host.state, y, this.height, x)) return;
		const lane = this.clips.laneAt(y);
		if (lane !== undefined) this.clips.menu(event, lane, x);
	}

	private onDoubleClick(event: MouseEvent): void {
		const state = this.host.state;
		const rect = this.timeline.getBoundingClientRect();
		const x = event.clientX - rect.left;
		const y = event.clientY - rect.top;
		if (y < RULER) return this.onRulerTwice(x, y);
		if (y >= this.height - OVERVIEW) return;
		const hit = autoAt(state, y, this.height, x);
		if (hit) return this.editor.removeAt(hit, x, y);
		// A double click on a clip opens its part's piano roll or step sequencer, from the clip's first bar (the code, for a
		// part made by code); on empty space of a part lane it draws an empty clip there.
		const index = this.clips.laneAt(y);
		if (index === undefined) return;
		const at = (x + state.scrollX) / state.zoom;
		const lane = state.lanes[index];
		const clip = lane?.clips.find((c) => at >= c.start && at < c.start + c.bars);
		if (!clip) return this.clips.draw(index, x);
		if (state.tracks[index]) this.host.post({ type: 'openClip', chain: index, bar: clip.start, ...(clip.key ? { clip: clip.key } : {}), ...(lane?.generated ? { generated: true } : {}) });
	}

	/** A double click on the ruler: zoom to what is picked, or to the song. On a scene: its bars are picked. */
	private onRulerTwice(x: number, y: number): void {
		const { state } = this.host;
		const at = (x + state.scrollX) / state.zoom;
		const scene = y < NUMBERS ? undefined : state.sections.find((s) => at >= s.start && at < s.start + s.cycles);
		if (scene) {
			const lane = state.marker?.lane ?? 0;
			state.clipPick = { lane, start: scene.start, bars: scene.cycles, range: true };
			state.marker = { lane, bar: scene.start };
			return this.invalidate();
		}
		if (state.clipPick) this.showBars(state.clipPick.start, state.clipPick.bars);
		else this.fit(true);
	}

	/** The bar the song is at, on the timeline. */
	private playhead(): number | undefined {
		const position = songNow(this.host.state);
		return position === undefined ? undefined : songPosition(position, this.host.state.sections);
	}

	private onKey(event: KeyboardEvent): void {
		const state = this.host.state;
		const key = event.key;
		if (this.time.key(event) || this.clips.key(event)) {
			// VS Code reads the keys that reach the window: Ctrl+E, Ctrl+J, Ctrl+R and others are commands of its own.
			event.stopPropagation();
			return event.preventDefault();
		}
		if (key === '+' || key === '=') this.zoomBy(1.5);
		else if (key === '-') this.zoomBy(1 / 1.5);
		else if (key === 'f' || key === 'F') this.setFollow(!state.follow);
		else if (key === 'ArrowRight') this.scrollBy(state.zoom * 4, 0);
		else if (key === 'ArrowLeft') this.scrollBy(-state.zoom * 4, 0);
		else if (key === 'Delete' || key === 'Backspace') {
			if (!this.editor.removeSelected()) return;
		} else if (key === 'u' || key === 'U') this.foldAll();
		else return;
		event.preventDefault();
	}

	/** Shows or folds every automation lane. */
	private foldAll(): void {
		const state = this.host.state;
		const all = state.automation.lanes.every((lane) => state.folded.has(lane.key));
		for (const lane of state.automation.lanes) {
			if (all) state.folded.delete(lane.key);
			else state.folded.add(lane.key);
		}
		this.host.keep();
		this.render();
	}

	private toggleFold(lane: AutomationLaneView): void {
		const folded = this.host.state.folded;
		if (folded.has(lane.key)) folded.delete(lane.key);
		else folded.add(lane.key);
		this.host.keep();
		this.render();
	}

	private drawHeads(): void {
		this.headInner.replaceChildren();
		this.host.state.tracks.forEach((track, index) => {
			const head = this.headInner.appendChild(el('div', `head${track.muted ? ' muted' : ''}`));
			head.style.height = `${LANE}px`;
			if (track.color) head.style.setProperty('--track-color', track.color);
			const name = head.appendChild(el('span', 'name', track.name || '(song)'));
			name.title = track.label || 'The song has no labels: its last expression plays';
			if (!track.label) return;
			const m = head.appendChild(el('button', `badge m${track.muted ? ' on' : ''}`, 'M'));
			m.title = 'Mute: the label gets a _';
			m.addEventListener('click', () => this.host.post({ type: 'toggle', chain: index, button: 'mute' }));
			const s = head.appendChild(el('button', `badge s${track.solo ? ' on' : ''}`, 'S'));
			s.title = 'Solo: the label gets an S';
			s.addEventListener('click', () => this.host.post({ type: 'toggle', chain: index, button: 'solo' }));
		});
		// A lane drawn over its part's row has no head of its own; a hidden one has none.
		const boxes = autoBoxes(this.host.state);
		this.host.state.automation.lanes.forEach((lane, i) => {
			if (boxes[i] && !boxes[i].onPart) this.headInner.appendChild(this.automationHead(lane));
		});
	}

	private automationHead(lane: AutomationLaneView): HTMLElement {
		const folded = this.host.state.folded.has(lane.key);
		const head = el('div', 'head auto');
		head.style.height = `${autoHeight(this.host.state, lane)}px`;
		head.style.setProperty('--track-color', lane.color ?? 'var(--vscode-descriptionForeground)');
		const fold = head.appendChild(el('button', 'fold', folded ? '▸' : '▾'));
		fold.title = folded ? 'Show the lane (U: every lane)' : 'Fold the lane (U: every lane)';
		fold.addEventListener('click', () => this.toggleFold(lane));
		const name = head.appendChild(el('span', 'name', lane.key));
		name.title = `Automation of ${lane.key}, ${lane.points.length} points, written in the song as an arrange() curve. Click empty space to add a point, drag to move (Shift: fine), double click or Delete to remove`;
		const led = head.appendChild(el('button', `led${lane.on ? ' on' : ''}`));
		led.title = lane.on ? 'The curve plays. Click to turn it off: the slider comes back and the curve waits in a comment' : 'Off: the slider was moved by hand, or turned off here. Click to let the curve play';
		led.addEventListener('click', () => this.host.post({ type: 'automationOn', key: lane.key, on: !lane.on }));
		return head;
	}

	private paint(): void {
		if (this.frame === -1) return;
		this.frame = 0;
		const state = this.host.state;
		if (state.mode !== 'arrangement') return;
		const w = this.width;
		const h = this.height;
		if (!w || !h) return;
		if (!state.zoom) this.fit();
		if (this.wantedBar !== undefined && state.sections.length) {
			state.scrollX = clampScroll(Math.max(0, this.wantedBar - 0.25) * state.zoom, state.zoom, songBars(state.sections), w);
			this.wantedBar = undefined;
			this.parked = true;
		}
		const position = songNow(state);
		const at = this.playhead();
		this.followPlayhead(at, w);
		if (fitCanvas(this.canvas, w, h)) this.layerDirty = true;
		if (this.layerDirty) {
			fitCanvas(this.layer, w, h);
			this.layerCtx.setTransform(pixelRatio(), 0, 0, pixelRatio(), 0, 0);
			drawLayer(this.layerCtx, this.view(), w, h);
			this.layerDirty = false;
		}
		const ratio = pixelRatio();
		const ctx = this.ctx;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		ctx.drawImage(this.layer, 0, 0);
		ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
		if (at !== undefined) drawPlayhead(ctx, this.view(), at, w, h);
		this.headInner.style.transform = `translateY(${-state.scrollY}px)`;
		this.host.readout(position);
		if (state.playing) this.schedule();
	}

	/** Follow: when the playhead leaves the right part of the view, the view pages on so it is at a tenth from the left. */
	private followPlayhead(at: number | undefined, w: number): void {
		const state = this.host.state;
		if (!state.playing) this.parked = false;
		if (!state.follow || at === undefined || !state.zoom) return;
		const x = at * state.zoom - state.scrollX;
		const seen = x <= w * 0.9 && x >= 0;
		if (seen) this.parked = false;
		if (seen || this.parked) return;
		state.scrollX = clampScroll(at * state.zoom - w * 0.1, state.zoom, songBars(state.sections), w);
		this.layerDirty = true;
	}

	/** What the timeline draws, at this moment. */
	private view(): TimelineView {
		const state = this.host.state;
		return {
			zoom: state.zoom,
			scrollX: state.scrollX,
			scrollY: state.scrollY,
			tracks: state.tracks,
			sections: state.sections,
			lanes: state.lanes,
			automation: state.automation.lanes,
			autoBoxes: autoBoxes(state),
			pointsOf: (lane) => pointsOf(state, lane),
			valueY,
			folded: state.folded,
			...(state.selected ? { selected: state.selected } : {}),
			loop: state.loop && { ...state.loop, picked: state.loopPicked },
			clipMarks: { pick: state.clipPick, ghost: state.ghost, marker: state.marker },
			colors: this.theme.current,
			font: getComputedStyle(this.panel).fontFamily,
		};
	}
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const g = canvas.getContext('2d');
	if (!g) throw new Error('no 2d context');
	return g;
}
