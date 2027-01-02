// The Session grid of the song tab's Session mode: parts as columns, scenes (sections) as rows, a scene button per row. A scene
// button launches the whole row on the next bar line; a cell launches its part alone (it loops that section or clip,
// the others go on), as in Live's Session view. A part in clip form (src/shared/partClips.ts) shows in each scene the
// clip it plays there, and its clips that no scene plays in rows below the scenes (src/shared/sessionGrid.ts): a click
// launches that clip, a double click opens its window, and on an empty cell adds one in that scene, Ctrl+R renames one, and a right click
// (a long press of a finger) lists these. The arrow keys go from cell to cell, and with Shift (or a click with Shift) they select
// several; Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D and Delete act on the selection, and on whole scenes from their buttons (gridEdit.ts). A drag moves a clip or a scene (cellDrag.ts). A part's title takes the keys and a drag for the whole part (partHeads.ts), and a tap of a finger on it shows its devices. A part made by
// code has a read-only cell where it plays, whose double click goes to its code. The grid is DOM: few cells, each takes
// focus and a tooltip.
import { type ArrangementTrack, type FromArrangement, type Lane, sectionAt, songPosition, textOnTint } from '../shared/arrangement.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';
import { clipName, NO_NAME } from '../shared/clipName.ts';
import type { RingView } from '../shared/controlSurface/ring.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import { LAUNCH_DEFAULTS, type LaunchSettings } from '../shared/launchSettings.ts';
import { countdownLabel } from '../shared/quantize.ts';
import { clipProgress, columnsOn, type ColumnState, columnState, runProgress } from '../shared/sessionColumn.ts';
import { blockOf, type CellBlock, type CellPlace, inBlock, sameCell } from '../shared/sessionBlock.ts';
import { clipLabel, columnCells, isFilled, pressCell, type SessionCell, type SessionRow, sessionRows } from '../shared/sessionGrid.ts';
import type { SamplePlace } from '../shared/sampleClip.ts';
import { pickAudio, readSamples, takeAudioDrops } from '../ui/audioFiles.ts';
import { el } from '../ui/dom.ts';
import { type MenuEntry, showMenu, showMenuUnder } from '../ui/menu.ts';
import { nameBox } from '../ui/nameBox.ts';
import { DOUBLE_MS, isTouch } from '../ui/touch.ts';
import { PlaceDrag } from '../ui/placeDrag.ts';
import { type EditedGrid, GridEdits } from './gridEdit.ts';
import { HandBar } from './handBar.ts';
import { type HeadedGrid, PartHeads } from './partHeads.ts';
import { GridMoves, type MovedGrid } from './gridMoves.ts';
import { RingFrames } from './rings.ts';
import { TakeCells } from './takeCells.ts';

/** The usual parts of a track, to name a scene without typing. */
const SCENE_NAMES = ['INTRO', 'VERSE', 'BUILD', 'DROP', 'BREAK', 'DOWN', 'PEAK', 'CHORUS', 'OUTRO'];

export interface GridSong {
	tracks: ArrangementTrack[];
	sections: ArrangementSection[];
	lanes: Lane[];
}

/**
 * What changes while the song plays: where it is, the scene that waits, the parts launched by hand (by column), and the
 * cycle the first change that waits for the song's launch quantization lands on (a launch or an edit).
 */
export interface GridTime {
	position: number | undefined;
	queued?: { section: number; at: number };
	/** The scene that plays again and again. */
	held?: number | undefined;
	launches: Map<number, ClipLaunchView>;
	lands?: number | undefined;
}

export class SessionGrid implements EditedGrid, MovedGrid, HeadedGrid {
	readonly root = el('div', 'session');
	readonly hand = new HandBar();
	/** After Copy or Cut under a finger: a tap on a cell puts the clip there. `scenes`: whole scenes were copied. */
	private placing: { scenes: boolean } | undefined;
	private waiting: [GridSong, GridTime] | undefined;
	/** The tap that starts the song unless another one follows. */
	private tapped: ReturnType<typeof setTimeout> | undefined;
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	song: GridSong = { tracks: [], sections: [], lanes: [] };
	private launches = new Map<number, ClipLaunchView>();
	/** What each column plays now and what waits there; empty while the song stands. */
	private columns: ColumnState[] = [];
	/** The row clicked for each column's launch: a clip that shows in several scenes lights there. */
	private launchRows = new Map<number, number>();
	private readonly rings = new RingFrames();
	private launch = LAUNCH_DEFAULTS;
	rows: SessionRow[] = [];
	/** The cells by column, then row. */
	private cells: SessionCell[][] = [];
	private sceneButtons: HTMLButtonElement[] = [];
	/** The countdown of whatever waits, in the title of the scenes' column. */
	private waitCount: HTMLElement | undefined;
	private slotCells: HTMLButtonElement[][] = [];
	/** The cell the keys act on; the column after the last part is that of the scenes. */
	picked: CellPlace = { row: 0, column: 0 };
	/** Where the selection started: it holds every cell between this one and `picked`. */
	private anchor: CellPlace = this.picked;
	private readonly edits: GridEdits;
	private readonly moves: GridMoves;
	readonly heads: PartHeads;
	readonly takes: TakeCells;

	constructor(
		private readonly post: (message: FromArrangement) => void,
		/** Shows why a gesture was not done, in the toolbar. */
		private readonly say: (text: string) => void,
	) {
		this.edits = new GridEdits(this, post, say);
		this.heads = new PartHeads(this, post);
		this.takes = new TakeCells(this, post);
		this.moves = new GridMoves(this, this.edits, post, say);
		new PlaceDrag<CellPlace>(this.root, {
			placeOf: (target) => this.cellOf(target),
			same: sameCell,
			canDrag: ({ row, column }) => (column === this.song.tracks.length ? this.rows[row]?.section !== undefined : isFilled(this.cells[column]?.[row]) && this.cells[column]?.[row]?.kind !== 'code'),
			markDrop: (place) => this.markDrop(place),
			markLifted: (place) => {
				this.grid.querySelector('.lifted')?.classList.remove('lifted');
				if (place) this.button(place)?.classList.add('lifted');
			},
			drop: (from, to, copy) => this.drop(from, to, copy),
		});
		this.root.tabIndex = -1;
		this.root.addEventListener('keydown', (event) => this.key(event));
		this.root.addEventListener('focusin', (event) => this.pick(event.target));
		// The Devices follow the hand, as Live's track selection. Not the focus: a redraw gives that back by itself.
		this.root.addEventListener('click', (event) => this.tellPart(event.target));
		this.root.addEventListener('keyup', (event) => event.key.startsWith('Arrow') && this.tellPart(event.target));
		// A press with Shift, or the right button on several selected cells, would move the focus and lose the selection.
		this.root.addEventListener('mousedown', (event) => {
			const place = this.cellOf(event.target);
			if (place && (event.shiftKey || (event.button === 2 && this.selectsMany() && inBlock(this.block(), place)))) event.preventDefault();
		});
		// In the capture phase: a click with Shift or Ctrl selects and launches nothing.
		this.root.addEventListener('click', (event) => {
			const alone = event.ctrlKey || event.metaKey;
			const place = event.shiftKey || alone || this.placing ? this.cellOf(event.target) : undefined;
			if (!place) return;
			event.stopPropagation();
			if (this.placing) this.putAt(place, this.placing.scenes);
			else this.select(alone && !event.shiftKey ? place : this.anchor, place);
			if (alone) this.tellPart(event.target);
		}, true);
		takeAudioDrops(
			this.root,
			(event) => this.cellOf(event.target),
			(cell) => this.markDrop(cell),
			(cell, files) => this.dropSamples(cell, files),
		);
	}

	private tellPart(target: EventTarget | null): void {
		const column = this.cellOf(target)?.column;
		if (!isTouch() && column !== undefined && column < this.song.tracks.length) this.post({ type: 'devices', chain: column, quiet: true });
	}

	/** The keys go to the selected cell from now on. */
	focus(): void {
		(this.button(this.picked) ?? this.root).focus();
	}

	/** The keys go from a title down to the first cell of its column. */
	enter(column: number): void {
		this.select({ row: 0, column }, { row: 0, column });
	}

	button({ row, column }: CellPlace): HTMLButtonElement | undefined {
		return column === this.song.tracks.length ? this.sceneButtons[row] : this.slotCells[row]?.[column];
	}

	/** The cell or the scene button that holds an element. */
	cellOf(target: EventTarget | null): { row: number; column: number } | undefined {
		const button = target instanceof Element ? target.closest('button') : null;
		for (const [row, cells] of this.slotCells.entries()) {
			const column = [...cells, this.sceneButtons[row]].findIndex((one) => one === button);
			if (button && column >= 0) return { row, column };
		}
		return undefined;
	}

	/** The cell that took the focus, by a key or a click, is the selected one. */
	private pick(target: EventTarget | null): void {
		const place = this.cellOf(target);
		if (place && (place.row !== this.picked.row || place.column !== this.picked.column)) this.picked = this.anchor = place;
		this.markPicked();
	}

	/** The cells between `from` and `to` are selected; the keys stay with `to`. */
	select(from: CellPlace, to: CellPlace): void {
		this.anchor = from;
		this.picked = to;
		this.markPicked();
		this.focus();
	}

	block(): CellBlock {
		return blockOf(this.anchor, this.picked, this.song.tracks.length);
	}

	copied(): void {
		if (!isTouch()) return;
		this.placing = { scenes: this.block().right >= this.song.tracks.length };
		this.showHand();
	}

	private putAt(place: CellPlace, scenes: boolean): void {
		const to = scenes ? { row: place.row, column: this.song.tracks.length } : place;
		if (to.column === this.song.tracks.length && !scenes) return this.say('A clip goes into a cell of a part');
		this.select(to, to);
		this.edits.run('paste');
	}

	/** What the picked cell can do, for a finger. */
	private showHand(): void {
		if (!isTouch() || !this.rows.length) return this.hand.root.replaceChildren();
		if (!this.placing) return this.hand.show(...this.edits.handButtons(this.picked));
		const done = () => {
			this.placing = undefined;
			this.showHand();
		};
		this.hand.show(this.placing.scenes ? 'Tap the scene to put it in' : 'Tap the cell to put it in', [{ label: 'Done', title: 'Taps launch clips again', run: done }]);
	}

	private selectsMany(): boolean {
		const { top, bottom, left, right } = this.block();
		return top !== bottom || left !== right;
	}

	cellAt({ row, column }: CellPlace): SessionCell | undefined {
		return this.cells[column]?.[row];
	}

	/** Where audio files over the grid would land. */
	private markDrop(cell: { row: number; column: number } | undefined): void {
		this.grid.querySelector('.drop')?.classList.remove('drop');
		if (cell) this.button(cell)?.classList.add('drop');
	}

	get rowCount(): number {
		return this.rows.length;
	}

	playing(): number[] {
		return this.song.tracks.map((_, column) => (isFilled(this.cells[column]?.[this.columns[column]?.playing ?? -1]) ? (this.columns[column]?.playing ?? -1) : -1));
	}

	/** A dragged clip lands in another cell, a dragged scene in the place of another. */
	private drop(from: CellPlace, to: CellPlace, copy: boolean | undefined): void {
		const scenes = this.song.tracks.length;
		const button = this.button(to);
		if (copy === undefined && button && (from.column === scenes || to.column !== scenes)) {
			showMenuUnder(button.getBoundingClientRect(), [{ label: 'Move here', run: () => this.drop(from, to, false) }, { label: 'Copy here', run: () => this.drop(from, to, true) }]);
			return;
		}
		if (from.column === scenes) {
			if (this.rows[to.row]?.section !== undefined) this.moves.moveTo(from.row, from.row, to.row > from.row ? to.row + 1 : to.row, !!copy);
			return;
		}
		if (to.column === scenes) return;
		this.select(from, from);
		this.edits.run(copy ? 'copy' : 'cut');
		this.placing = undefined;
		this.select(to, to);
		this.edits.run('paste');
	}

	/** The name of a scene, typed in its button; under a finger from a list, which can lead to typing. */
	renameScene(row: number): void {
		const button = this.sceneButtons[row];
		if (!button || !isTouch()) return this.typeSceneName(row);
		const name = (label: string): MenuEntry => ({ label, run: () => this.post({ type: 'sceneEdit', op: 'rename', first: row, last: row, label }) });
		showMenuUnder(button.getBoundingClientRect(), [...SCENE_NAMES.map(name), 'separator', { label: 'Another name...', run: () => this.typeSceneName(row) }], 'end');
	}

	private typeSceneName(row: number): void {
		const button = this.sceneButtons[row];
		const label = this.song.sections[row]?.label;
		if (!button || label === undefined || this.rows[row]?.section === undefined) return;
		nameBox(this.grid, { left: button.offsetLeft, top: button.offsetTop + 2, width: button.offsetWidth }, label, (text) => {
			const to = text.charAt(0).toUpperCase() + text.slice(1);
			this.post({ type: 'sceneEdit', op: 'rename', first: row, last: row, label: to });
			return true;
		}, { says: 'Name of the scene', closed: () => this.drawWaiting() });
	}

	/** The name of the clips of `places`, typed in the first one's cell. */
	rename(place: CellPlace, key: string, places: readonly CellPlace[]): void {
		const slot = this.button(place);
		if (!slot) return;
		nameBox(this.grid, { left: slot.offsetLeft, top: slot.offsetTop + 2, width: slot.offsetWidth }, key, (text) => {
			const to = clipName(text);
			if (!to) this.say(NO_NAME);
			else this.edits.renameTo(places, to);
			return !!to;
		}, { closed: () => this.drawWaiting() });
	}

	/** Audio files the user picks, for the cell: a phone has no drag from outside. */
	addSamples(place: CellPlace): void {
		void pickAudio().then((files) => files.length && this.dropSamples(place, files));
	}

	/** Audio files as a clip of the cell's part in its scene. On a scene, or beside the cells: as parts of their own. */
	private dropSamples(cell: { row: number; column: number } | undefined, files: File[]): void {
		if (!files.length) return this.say('Only audio files can be dropped here');
		const index = cell && this.rows[cell.row]?.section;
		const section = index === undefined ? undefined : this.song.sections[index];
		const chain = cell && cell.column < this.song.tracks.length ? cell.column : undefined;
		const place: SamplePlace = { ...(chain === undefined ? {} : { chain }), ...(section && { start: section.start, bars: section.cycles }) };
		readSamples(files).then((samples) => this.post({ type: 'dropSamples', samples, scenes: true, ...place }), (error: Error) => this.say(error.message));
	}

	private markPicked(): void {
		this.grid.querySelector('.picked')?.classList.remove('picked');
		this.button(this.picked)?.classList.add('picked');
		this.showHand();
		const block = this.selectsMany() ? this.block() : undefined;
		this.rows.forEach((_, row) => {
			for (let column = 0; column <= this.song.tracks.length; column++) this.button({ row, column })?.classList.toggle('selected', !!block && inBlock(block, { row, column }));
		});
	}

	/** The song that came while a name was typed. */
	drawWaiting(): void {
		const next = this.waiting;
		this.waiting = undefined;
		if (next) this.draw(...next);
	}

	/** Builds the grid for a song, then shows `time` on it. Not under a name that is being typed: that would take it half done. */
	draw(song: GridSong, time: GridTime): void {
		if (this.grid.querySelector('.name-box')) return void (this.waiting = [song, time]);
		this.song = song;
		const { tracks, sections, lanes } = song;
		// The new cells take the place of the one that has the keys.
		const focused = this.root.contains(document.activeElement);
		const onTitle = this.heads.focused;
		this.rows = sessionRows(sections, lanes);
		this.cells = tracks.map((_, column) => columnCells(lanes[column], sections, this.rows));
		this.grid.replaceChildren();
		this.grid.style.gridTemplateColumns = `${tracks.map(() => 'var(--col)').join(' ')} var(--scenes)`;
		this.heads.draw(this.grid);
		const scenes = this.grid.appendChild(el('div', 'title scenes-title sticky-right', 'Scenes'));
		this.waitCount = scenes.appendChild(el('span', 'count'));
		this.waitCount.title = "Bars and beats until the launch or the edit that waits lands, on the song's Quantization";
		scenes.append(this.sceneTool('+', 'A new empty scene below the selected one', () => this.edits.addScene()), this.sceneTool('-', 'Take the selected scene out of the song (Ctrl+Z brings it back)', () => this.edits.removeScenes()));
		this.slotCells = this.rows.map((_, row) => tracks.map((track, column) => this.slot(track, row, column)));
		this.sceneButtons = [];
		this.slotCells.forEach((cells, row) => {
			for (const cell of cells) this.grid.appendChild(cell);
			this.sceneButtons.push(this.grid.appendChild(this.scene(this.rows[row], row)));
		});
		tracks.forEach((track, index) => this.grid.appendChild(this.status(track, index)));
		const last = this.grid.appendChild(el('div', 'status sticky-right'));
		const add = last.appendChild(el('button', 'badge add-part', '+ Part'));
		add.title = 'Add a part: an empty column for drums or a melody, or a sound of the Browser';
		add.addEventListener('click', () => showMenuUnder(add.getBoundingClientRect(), this.heads.newParts(), 'end'));
		this.rings.draw(this.grid, tracks.length, this.rows.length);
		this.tick(time);
		const within = ({ row, column }: CellPlace) => ({ row: Math.min(row, Math.max(0, this.rows.length - 1)), column: Math.min(column, tracks.length) });
		[this.picked, this.anchor] = [within(this.picked), within(this.anchor)];
		if (onTitle) this.heads.select();
		else if (focused) this.focus();
		else this.markPicked();
	}

	/** The cells the parts were launched from, also by a control surface. */
	setLaunchRows(rows: [column: number, row: number][]): void {
		this.launchRows = new Map(rows);
	}

	/** The frames of the control surfaces; one that moved is scrolled into sight. */
	setRings(rings: RingView[], launch: LaunchSettings): void {
		this.launch = launch;
		this.rings.set(rings, this.grid, this.song.tracks.length, this.rows.length);
	}

	private sceneTool(sign: string, title: string, run: () => void): HTMLButtonElement {
		const button = el('button', 'scene-tool', sign);
		button.title = title;
		button.setAttribute('aria-label', title);
		button.addEventListener('click', run);
		return button;
	}

	private slot(track: ArrangementTrack, row: number, column: number): HTMLButtonElement {
		const cell = this.cells[column]?.[row] ?? { kind: 'empty' };
		const filled = isFilled(cell);
		const records = this.takes.at({ row, column });
		const slot: HTMLButtonElement = el('button', `slot${filled ? ' filled' : ''}${records ? ' records' : ''}${cell.kind === 'code' ? ' code' : ''}${track.muted ? ' muted' : ''}`);
		const scene = this.rows[row]?.section;
		if (scene !== undefined) Object.assign(slot.dataset, { scene, lane: column });
		if (track.color) {
			slot.style.setProperty('--track-color', track.color);
			// The shares of arrangement.css.
			slot.style.setProperty('--slot-text', textOnTint(track.color, cell.kind === 'code' ? 0.22 : 0.55, document.body.classList.contains('vscode-light')));
		}
		const section = this.rows[row]?.label ?? '';
		if (filled) {
			slot.appendChild(el('span', 'tri'));
			slot.appendChild(el('span', 'label', cell.kind === 'code' ? 'code' : (clipLabel(cell, this.song.lanes[column], track.name) ?? section)));
		}
		slot.title = records ? `Record the microphone into ${section}. The scene starts at the next bar line, and the take with it` : cellTitle(track.name, cell, section, scene !== undefined);
		slot.addEventListener('click', (event) => {
			// Safari gives a clicked button no focus.
			slot.focus();
			clearTimeout(this.tapped);
			// The second click of a double click does not stop what the first one launched. It does launch a clip that the first one stopped.
			if (event.detail > 1 && filled && (this.tapped || pressCell(cell, row, this.columns[column], this.launch.mode) === 'stop')) return;
			this.tapped = undefined;
			// A double tap opens a clip without starting the song: the first tap waits for a second one.
			if (isTouch() && filled && !this.columns.length) this.tapped = setTimeout(() => this.launchTapped(row, column, cell), DOUBLE_MS);
			else this.launchCell(row, column, cell);
		});
		if (!records) slot.addEventListener('dblclick', () => (filled ? this.openClip({ row, column }, cell) : this.addClip({ row, column })));
		slot.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			this.menuOn({ row, column });
			showMenu(event.clientX, event.clientY, this.edits.cellMenu({ row, column }));
		});
		return slot;
	}

	/** A double click on a clip: its window, as in the Arrangement. For a part made by code, its code. */
	private openClip({ row, column }: CellPlace, cell: SessionCell): void {
		if (cell.kind === 'code') return this.post({ type: 'openClip', chain: column, bar: 0, generated: true });
		const scene = this.rows[row]?.section;
		const bar = scene === undefined ? 0 : (this.song.sections[scene]?.start ?? 0);
		this.post({ type: 'openClip', chain: column, bar, ...(cell.kind === 'clip' ? { clip: cell.key } : {}) });
	}

	/** A menu acts on the selection when it opens on it, else on its own cell. A cell of a selected scene is on its own too. */
	private menuOn(place: CellPlace): void {
		const { tracks } = this.song;
		const cellOfScene = place.column < tracks.length && this.block().right >= tracks.length;
		if (cellOfScene || !this.selectsMany() || !inBlock(this.block(), place)) this.select(place, place);
	}

	/** A scene's launch button; a row of clips that no scene plays has a disabled one named by the clip. */
	private scene(sessionRow: SessionRow | undefined, row: number): HTMLButtonElement {
		const scene = el('button', 'scene sticky-right');
		const section = sessionRow?.section === undefined ? undefined : this.song.sections[sessionRow.section];
		if (!section) {
			scene.disabled = true;
			if (sessionRow) {
				scene.appendChild(el('span', 'label', sessionRow.label));
				scene.title = `Clips ${sessionRow.label} that no scene plays: a click on a cell launches it`;
			}
			return scene;
		}
		scene.dataset.scene = String(sessionRow?.section);
		scene.appendChild(el('span', 'tri'));
		scene.appendChild(el('span', 'num', String(row + 1)));
		scene.appendChild(el('span', 'label', section.label));
		scene.appendChild(el('span', 'count'));
		scene.title = `Launch ${section.label} (${section.cycles} bars from bar ${section.start + 1}) on the next boundary of the Quantization. It plays again and again until you launch another scene or press Back to Arrangement. While a clip of ${section.label} plays, a click stops all of them. Ctrl+D duplicates the scene, a right click has more`;
		scene.addEventListener('click', (event) => {
			// Safari gives a clicked button no focus.
			scene.focus();
			const on = this.launch.mode === 'toggle' ? columnsOn(this.columns, row) : [];
			// The second click of a double click does not stop what the first one launched.
			if (on.length && event.detail > 1) return;
			if (on.length) {
				for (const chain of on) this.post({ type: 'launchClip', chain, row });
				return;
			}
			this.post({ type: 'launch', section: row });
			// A finger has no Enter: the buttons below are for the scene it tapped.
			if (isTouch() || !this.launch.selectNextScene) return;
			// As in Live the next scene is selected, so Enter goes on through the song.
			const next = { row: row + 1, column: this.song.tracks.length };
			if (this.rows[next.row]?.section !== undefined) this.select(next, next);
		});
		scene.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			this.menuOn({ row, column: this.song.tracks.length });
			showMenu(event.clientX, event.clientY, this.edits.sceneMenu(row));
		});
		return scene;
	}

	private status(track: ArrangementTrack, index: number): HTMLElement {
		const status = el('div', 'status');
		if (!track.label) return status;
		const m = status.appendChild(el('button', `badge m${track.muted ? ' on' : ''}`, 'M'));
		m.title = 'Mute: the label gets a _';
		m.addEventListener('click', () => this.post({ type: 'toggle', chain: index, button: 'mute' }));
		const s = status.appendChild(el('button', `badge s${track.solo ? ' on' : ''}`, 'S'));
		s.title = 'Solo: the label gets an S';
		s.addEventListener('click', () => this.post({ type: 'toggle', chain: index, button: 'solo' }));
		return status;
	}

	/**
	 * A cell: as Live's clip launch, the part loops that section or clip from the next bar line and the others go on. The
	 * cell that plays already stops at the next boundary, and so does an empty section cell. An empty cell of a part in
	 * clip form does nothing on a click: its double click adds a clip.
	 */
	private launchCell(row: number, column: number, cell: SessionCell): void {
		const press = pressCell(cell, row, this.columns[column], this.launch.mode);
		if (press === 'code') return this.say(`${this.song.tracks[column]?.name ?? 'This part'} is made by code: its clips are read-only. Double click to go to its code`);
		if (this.takes.at({ row, column })) return this.takes.record({ row, column });
		if (press === 'empty' && this.song.lanes[column]?.form === 'clips') return;
		// The cell clicked is where a clip that shows in several scenes lights.
		this.launchRows.set(column, row);
		this.post({ type: 'launchClip', chain: column, row, ...(typeof press === 'object' ? press : {}) });
	}

	private launchTapped(row: number, column: number, cell: SessionCell): void {
		this.tapped = undefined;
		this.launchCell(row, column, cell);
	}

	/**
	 * A double click on an empty cell: a new empty clip in the part, which takes the part into clip form. In a scene's row
	 * the part plays it in that scene (`draw` over the section, one edit), so it lands in that row.
	 */
	addClip({ row, column }: CellPlace): void {
		if (isFilled(this.cells[column]?.[row])) return;
		const lane = this.song.lanes[column];
		if (!lane?.form) return this.say(`${this.song.tracks[column]?.name ?? 'This part'}: ${lane?.reason ?? 'its clips cannot be edited'}`);
		const index = this.rows[row]?.section;
		const section = index === undefined ? undefined : this.song.sections[index];
		const gesture = section ? { op: 'draw' as const, start: section.start, bars: section.cycles } : { op: 'add' as const };
		this.post({ type: 'clipEdit', chain: column, part: lane.chain, gesture, scenes: true });
	}

	private key(event: KeyboardEvent): void {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') this.select({ row: 0, column: 0 }, { row: this.rows.length - 1, column: this.song.tracks.length - 1 });
		else if (event.key === 'Escape' && this.selectsMany()) this.select(this.picked, this.picked);
		else if (!this.moves.key(event) && !this.edits.key(event)) return this.moveFocus(event);
		event.preventDefault();
		// Else VS Code runs its own command for the same keys.
		event.stopPropagation();
	}

	/** Arrows move between slots and scene buttons, with Shift the selection grows; Enter launches (a button does that by itself). */
	private moveFocus(event: KeyboardEvent): void {
		const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
		const move = moves[event.key];
		if (!move) return;
		event.preventDefault();
		if (event.key === 'ArrowUp' && !event.shiftKey && !this.picked.row && this.picked.column < this.song.tracks.length) return this.heads.select(this.picked.column);
		const to = {
			row: Math.min(this.slotCells.length - 1, Math.max(0, this.picked.row + move[0])),
			column: Math.min(this.song.tracks.length, Math.max(0, this.picked.column + move[1])),
		};
		this.select(event.shiftKey ? this.anchor : to, to);
	}

	/** The playing scene and cells, what waits with its countdown, and the progress of what plays. Each frame while playing. */
	tick(time: GridTime): void {
		this.launches = time.launches;
		const { position, queued, lands } = time;
		if (this.waitCount) this.waitCount.textContent = lands !== undefined && position !== undefined && lands > position ? countdownLabel(lands - position) : '';
		const scene = position === undefined ? -1 : sectionAt(this.song.sections, position);
		const states = this.song.tracks.map((_, column) => columnState(this.cells[column] ?? [], { scene, position, queuedScene: queued?.section, own: this.launches.get(column), ownRow: this.launchRows.get(column) }));
		this.columns = position === undefined ? [] : states;
		this.sceneButtons.forEach((button, row) => {
			button.classList.toggle('stops', columnsOn(this.columns, row).length > 0);
			button.classList.toggle('playing', row === scene && !this.launches.size);
			button.classList.toggle('queued', row === queued?.section);
			button.classList.toggle('held', row === time.held);
			const count = button.querySelector('.count') as HTMLElement | null;
			if (!count) return;
			count.textContent = row === queued?.section && position !== undefined ? countdownLabel(queued.at - position) : '';
		});
		states.forEach((state, column) => this.tickColumn(column, state, position));
	}

	private tickColumn(column: number, state: ColumnState, position: number | undefined): void {
		this.slotCells.forEach((cells, row) => {
			const slot = cells[column];
			if (!slot) return;
			const filled = slot.classList.contains('filled');
			slot.classList.toggle('playing', row === state.playing && filled);
			slot.classList.toggle('queued', row === state.queued && filled);
			slot.classList.toggle('launched', row === state.playing && state.launched && filled);
			if (row !== state.playing || !filled) slot.querySelector('.progress')?.remove();
			else if (position !== undefined) progressBar(slot, this.cellProgress(column, row, position));
		});
		// A part stopping at the next bar: its column's title blinks; stopped, it is dim.
		this.grid.children[column]?.classList.toggle('stopping', state.queued === -2);
		this.grid.children[column]?.classList.toggle('stopped', state.launched && state.playing === -1);
	}

	/** How far into its loop, section or run the cell that plays is, 0 to 1. */
	private cellProgress(column: number, row: number, position: number): number {
		const own = this.launches.get(column);
		const lane = this.song.lanes[column];
		const cell = this.cells[column]?.[row];
		const index = this.rows[row]?.section;
		const section = index === undefined ? undefined : this.song.sections[index];
		if (lane && cell?.kind === 'clip') return clipProgress(lane, cell.key, own, position, this.song.sections, section);
		if (lane?.generated) return runProgress(lane, position, this.song.sections);
		if (!section) return 0;
		const into = own && position >= own.at ? (position - own.at) % section.cycles : songPosition(position, this.song.sections) - section.start;
		return Math.min(1, Math.max(0, into / section.cycles));
	}
}

/** The tooltip of a cell in row `row` (a scene's name, or the key of a row below the scenes). */
function cellTitle(name: string, cell: SessionCell, row: string, scene: boolean): string {
	if (cell.kind === 'code') return `${name} is made by code: its clips are read-only. Double click: go to its code`;
	if (cell.kind === 'clip') return `Clip ${cell.key} of ${name}${scene ? ` in ${row}` : ''}. Click: it loops from the next bar, the other parts go on; a click on a clip that plays stops it. Double click: edit it. Right click: more`;
	if (cell.kind === 'section' && cell.filled) return `${name} in ${row}. Click: ${name} alone loops ${row} from the next bar, the other parts go on; click again to stop it. Double click: edit the clip`;
	if (cell.kind === 'section') return `${name} is silent in ${row}. Click: stop ${name} at the next bar. Double click: a new empty clip in ${row}`;
	return scene ? `Double click: a new empty clip of ${name} in ${row}` : `Double click: a new empty clip of ${name}`;
}

function progressBar(slot: HTMLElement, progress: number): void {
	const bar = (slot.querySelector('.progress') as HTMLElement | null) ?? slot.appendChild(el('span', 'progress'));
	bar.style.width = `${progress * 100}%`;
}
