// The Arrangement and the Session of a song tab's viewport: the song as a timeline (sections on a bar ruler, one lane
// per part, a clip where a part plays) or as a Session grid (parts by sections, a launch button per section). The host
// sends the parts, the sections and the clips the engine sampled; the panel draws them and sends back seeks, launches
// and M / S clicks. See "Arrangement view" in doc/ARCHITECTURE.md.
//
// The panel mounts into any element and keeps all its state in itself, so a page can hold two. It adds no listener to
// window or document: the page forwards the host's messages to `handle`.
import './arrangement.css';
import { type ArrangementMode, type FromArrangement, type Lane, sectionAt, songBars, songPosition, type ToArrangement } from '../shared/arrangement.ts';
import { readArrangementSaved } from '../shared/arrangementSaved.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';
import type { TakeView } from '../shared/audioTake.ts';
import type { AutomationView } from '../shared/automation.ts';
import { type ArrangementSection, cycleToBarBeat } from '../shared/controls.ts';
import { columnCells, isFilled, sessionRows } from '../shared/sessionGrid.ts';
import { el } from '../ui/dom.ts';
import { BackButton } from './backButton.ts';
import { takeMidiFile } from './midiDrag.ts';
import { SessionGrid } from './grid.ts';
import { listenSongKeys } from './songKeys.ts';
import type { SongKey } from '../shared/songKeys.ts';
import { TakeBar } from './takeBar.ts';
import { TimelinePane } from './pane.ts';
import { type ArrangementState, newArrangementState, type PaneHost, songNow } from './state.ts';

export interface ArrangementPanelOptions {
	/** The element the panel mounts into. */
	root: HTMLElement;
	post: (message: FromArrangement) => void;
	/** Where the view state (zoom, follow, snap, folded lanes) is kept for the next start. */
	state: { get(): unknown; set(value: unknown): void };
	/** The view shown first: the timeline or the Session grid. */
	mode: ArrangementMode;
	/** Where the tools go. Without it the panel has a bar of its own for them, the song's name and the position. */
	tools?: HTMLElement;
	/** Where Back to Arrangement goes, when the tools are not in the panel's own bar. */
	back?: HTMLElement;
}

export class ArrangementPanel {
	/** The panel's own element, under the root it was given. Every rule of arrangement.css is under its class. */
	readonly element = el('div', 'arrangement-panel');
	private readonly state: ArrangementState;
	private readonly post: (message: FromArrangement) => void;
	private readonly store: ArrangementPanelOptions['state'];
	private readonly songName: HTMLElement;
	private readonly note: HTMLElement;
	private readonly readout: HTMLElement;
	private readonly pane: TimelinePane;
	private readonly grid: SessionGrid;
	private readonly takeBar: TakeBar;
	private take: TakeView | undefined;
	private sessionFrame = 0;
	/** A line for a moment: why a gesture was not done, or what it changed. It takes no focus and no click. */
	private said: string | undefined;
	private sayTimer: ReturnType<typeof setTimeout> | undefined;
	private disposed = false;
	/** Back to Arrangement. */
	private readonly back: BackButton;

	constructor(options: ArrangementPanelOptions) {
		this.post = options.post;
		this.store = options.state;
		// In the page before the pane reads its theme colors from it.
		options.root.appendChild(this.element);
		this.state = newArrangementState(options.mode, readArrangementSaved(options.state.get()));
		const bar = this.element.appendChild(el('div', 'bar'));
		this.songName = bar.appendChild(el('span', 'song'));
		this.note = bar.appendChild(el('span', 'note'));
		// Read out by a screen reader when it has finished what it says.
		this.note.setAttribute('role', 'status');
		bar.appendChild(el('span', 'spacer'));
		this.readout = bar.appendChild(el('span', 'readout', ''));
		this.readout.title = 'Bar and beat of the song while it plays';
		const host: PaneHost = {
			state: this.state,
			post: (message) => this.post(message),
			keep: () => this.keep(),
			readout: (position) => this.updateReadout(position),
			say: (text) => this.say(text),
			reveal: (lane, bar) => this.pane.reveal(lane, bar),
		};
		this.pane = new TimelinePane(host, this.element);
		(options.tools ?? bar).appendChild(this.pane.tools);
		this.back = new BackButton(() => this.post({ type: 'release' }));
		if (options.back) options.back.append(this.back.root);
		else bar.before(this.back.root);
		if (options.tools) {
			// The strip says the song's position, and its tab the name.
			this.element.classList.add('bare');
			bar.replaceChildren(this.note);
		}
		this.element.appendChild(this.pane.root);
		this.grid = new SessionGrid(this.post, (text) => this.say(text));
		this.takeBar = new TakeBar(this.post);
		this.element.append(this.grid.root, this.takeBar.root, this.grid.hand.root);
		for (const { root } of [this.pane, this.grid]) listenSongKeys(root, (key) => this.songKey(key));
		this.setMode(this.state.mode);
	}

	/** The Arrangement draws the timeline, the Session the grid. */
	setMode(mode: ArrangementMode): void {
		this.state.mode = mode;
		this.pane.root.hidden = mode !== 'arrangement';
		this.grid.root.hidden = this.grid.hand.root.hidden = mode !== 'session';
		this.pane.tools.hidden = mode !== 'arrangement';
		this.render();
	}

	/** The keys go to the view shown: the timeline, or the selected cell of the grid. */
	focus(): void {
		if (this.state.mode === 'session') this.grid.focus();
		else this.pane.root.focus();
	}

	/** A key for the whole song: what needs the song's parts or its cursor is answered here, the rest by the page. */
	private songKey(key: SongKey): void {
		const { state } = this;
		if (key.do === 'release') return this.post({ type: 'release' });
		if (key.do === 'toggle') {
			const inHand = state.mode === 'session' ? this.grid.picked.column : (state.clipPick?.lane ?? state.marker?.lane);
			const chain = key.part ?? inHand;
			if (chain !== undefined && state.tracks[chain]?.label) this.post({ type: 'toggle', chain, button: key.button });
			return;
		}
		if (key.do === 'play' && !state.playing) {
			const cycle = key.on ? state.stoppedAt : state.mode === 'arrangement' ? state.marker?.bar : undefined;
			if (cycle !== undefined && cycle < songBars(state.sections)) return this.post({ type: 'play', cycle });
		}
		this.post({ type: 'songKey', key });
	}

	/** A message from the host. */
	handle(message: ToArrangement): void {
		if (this.disposed) return;
		const state = this.state;
		switch (message.type) {
			case 'model':
				return this.setModel(message);
			case 'automation':
				this.setAutomation(message.automation);
				return this.render();
			case 'clipFile':
				return takeMidiFile(state, message);
			case 'notice':
				return this.say(message.text);
			case 'showBar':
				return this.pane.showBar(message.bar);
			case 'clock':
				state.clock = { cycle: message.cycle, cps: message.cps, at: message.at, ...(message.lands === undefined ? {} : { lands: message.lands }) };
				if (state.mode === 'arrangement') this.pane.schedule();
				return;
			case 'playing':
				state.playing = message.on;
				if (!message.on) {
					const position = songNow({ ...state, playing: true });
					if (position !== undefined) state.stoppedAt = songPosition(position, state.sections);
					state.clock = undefined;
					state.queued = undefined;
					state.held = undefined;
				}
				this.showBack();
				if (state.mode === 'arrangement') this.pane.schedule();
				else this.sessionLoop();
				return;
			case 'clipLaunches':
				state.launches = launchesByColumn(state.lanes, message.launches);
				if (message.rows) this.grid.setLaunchRows(message.rows);
				this.showBack();
				if (state.mode === 'session') this.sessionLoop();
				return;
			case 'held':
				state.held = message.section;
				return this.showBack();
			case 'loop':
				state.loop = message.loop;
				return this.pane.invalidate();
			case 'take':
				this.take = message.take;
				return this.showTake();
			case 'rings':
				return this.grid.setRings(message.rings, message.launch);
			case 'jump':
				if (message.state === 'queued') state.queued = { section: message.section, at: message.at };
				else if (state.queued?.section === message.section) state.queued = undefined;
				if (state.mode === 'session') this.sessionLoop();
				return;
			case 'report':
				// After the next frame, so what is reported has been drawn.
				requestAnimationFrame(() => requestAnimationFrame(() => this.report()));
				return;
		}
	}

	private showTake(): void {
		const { mode, lanes } = this.state;
		this.takeBar.show(this.take, mode === 'session' && lanes.some(({ audio }) => audio));
		if (this.take?.now) this.grid.takes.show(this.take.now);
		else this.grid.takes.clear();
	}

	private showBack(): void {
		const { playing, held, launches, sections } = this.state;
		this.back.show(playing && (held !== undefined || launches.size > 0), held === undefined ? undefined : sections[held]?.label);
	}

	/** Stops the frames, the observers and the theme poll, and takes the panel out of its root. */
	dispose(): void {
		this.disposed = true;
		cancelAnimationFrame(this.sessionFrame);
		clearTimeout(this.sayTimer);
		this.pane.dispose();
		this.pane.tools.remove();
		this.back.root.remove();
		this.element.remove();
	}

	private setModel(message: Extract<ToArrangement, { type: 'model' }>): void {
		const state = this.state;
		const songChanged = message.song !== state.song;
		const lengthChanged = songBars(message.sections) !== songBars(state.sections);
		state.song = message.song;
		state.tracks = message.tracks;
		state.sections = message.sections;
		state.lanes = message.lanes;
		state.sampled = message.sampled;
		// The clip may play other notes now.
		state.midiFile = undefined;
		state.stale = !!message.stale;
		// A song that says nowhere how long it is plays on: its lanes fade out to the right.
		this.pane.root.classList.toggle('endless', !!message.endless);
		// The clips as written now: a dragged clip's outline gives way to the clip itself.
		if (!this.pane.draggingClip) state.ghost = undefined;
		if (message.automation) this.setAutomation(message.automation);
		if (songChanged) {
			state.scrollY = 0;
			state.queued = state.loop = state.stoppedAt = state.marker = state.clipPick = undefined;
		}
		if ((songChanged || lengthChanged) && !state.zoomedByHand) state.zoom = 0;
		this.render();
	}

	/** The host's lanes. A drag in progress keeps its own copy; a finished one gives way to what was written. */
	private setAutomation(next: AutomationView): void {
		const state = this.state;
		state.automation = next;
		if (!this.pane.dragging) state.editing = undefined;
		const pick = state.selected;
		if (pick && !next.lanes.find((lane) => lane.key === pick.key)?.points[pick.index]) state.selected = undefined;
	}

	private say(text: string): void {
		this.said = text;
		clearTimeout(this.sayTimer);
		this.sayTimer = setTimeout(() => {
			this.said = undefined;
			this.render();
		}, 5000);
		this.render();
	}

	private keep(): void {
		const { zoom, follow, folded, snap, autoShow } = this.state;
		this.store.set({ zoom, follow, folded: [...folded], snap, autoShow });
	}

	private render(): void {
		const state = this.state;
		this.songName.textContent = state.song ?? 'No song';
		this.songName.title = state.song ?? '';
		this.note.classList.toggle('warn', state.stale || !!this.said);
		this.note.textContent = this.said ?? (state.stale ? 'code does not parse, showing the last good state' : !state.song ? 'Open a .strudel file' : !state.sampled ? 'Play the song to see where each part plays' : '');
		this.pane.render();
		if (state.mode === 'session') {
			this.grid.draw({ tracks: state.tracks, sections: state.sections, lanes: state.lanes }, this.gridTime());
			this.sessionLoop();
		}
		this.showTake();
	}

	private gridTime() {
		const state = this.state;
		return { position: songNow(state), launches: state.launches, lands: state.clock?.lands, held: state.held, ...(state.queued ? { queued: state.queued } : {}) };
	}

	/** Each frame while the song plays: the grid's playing cells, countdowns and progress. One frame waits at a time. */
	private sessionLoop(): void {
		cancelAnimationFrame(this.sessionFrame);
		this.sessionFrame = 0;
		const state = this.state;
		if (this.disposed || state.mode !== 'session') return;
		const position = songNow(state);
		if (state.queued && position !== undefined && position > state.queued.at + 1) state.queued = undefined;
		this.grid.tick(this.gridTime());
		this.updateReadout(position);
		if (state.playing || state.queued) this.sessionFrame = requestAnimationFrame(() => this.sessionLoop());
	}

	private updateReadout(position: number | undefined): void {
		if (position === undefined) {
			this.readout.textContent = '';
			return;
		}
		const sections = this.state.sections;
		const { bar, beat } = cycleToBarBeat(songPosition(position, sections));
		const section = sections[sectionAt(sections, position)];
		this.readout.textContent = `${String(bar).padStart(3, '0')}.${beat}${section ? `  ${section.label}` : ''}`;
	}

	/** What the panel shows, for the integration test. */
	private report(): void {
		if (this.disposed) return;
		const { mode, sections, lanes, automation, queued } = this.state;
		const position = songNow(this.state);
		const timeline = mode === 'arrangement';
		this.post({
			type: 'state',
			mode,
			sections: sections.map((s) => s.label),
			lanes: lanes.length,
			clips: lanes.reduce((sum, lane) => sum + lane.clips.length, 0),
			cells: filledCells(sections, lanes),
			playhead: position === undefined ? undefined : Math.round(songPosition(position, sections) * 100) / 100,
			playingScene: position === undefined ? -1 : sectionAt(sections, position),
			queued: queued?.section,
			automationLanes: timeline ? automation.lanes.length : 0,
			automationPoints: automation.lanes.reduce((sum, lane) => sum + lane.points.length, 0),
			reenable: this.pane.reenable,
			width: timeline ? this.pane.width : this.grid.root.clientWidth,
			height: timeline ? this.pane.height : this.grid.root.clientHeight,
		});
	}
}

function launchesByColumn(lanes: Lane[], launches: ClipLaunchView[]): Map<number, ClipLaunchView> {
	return new Map(launches.flatMap((launch) => {
		const column = lanes.findIndex((lane) => lane.chain === launch.chain);
		return column >= 0 ? [[column, launch] as const] : [];
	}));
}

/** The filled cells of the Session grid: what each part plays in each scene, and its clips that no scene plays. */
function filledCells(sections: ArrangementSection[], lanes: Lane[]): number {
	const rows = sessionRows(sections, lanes);
	return lanes.reduce((sum, lane) => sum + columnCells(lane, sections, rows).filter(isFilled).length, 0);
}
