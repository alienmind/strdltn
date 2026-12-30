// The Session grid of the song tab's Session mode: parts as columns, scenes (sections) as rows, a scene button per row. A scene
// button launches the whole row on the next bar line; a cell launches its part alone (it loops that section or clip,
// the others go on), as in Live's Session view. A part in clip form (src/shared/partClips.ts) shows in each scene the
// clip it plays there, and its clips that no scene plays in rows below the scenes (src/shared/sessionGrid.ts): a click
// launches that clip, a double click on an empty cell adds one in that scene, F2 or Ctrl+R renames one, and a right click
// (a long press of a finger) lists these. The arrow keys go from cell to cell, and Ctrl+C, Ctrl+X, Ctrl+V and Delete act on
// the selected one (src/shared/sessionEdit.ts). A tap on a part's title shows its devices. A part made by
// code has a read-only cell where it plays, whose double click goes to its code. The grid is DOM: few cells, each takes
// focus and a tooltip.
import { type ArrangementTrack, type FromArrangement, type Lane, sectionAt, songPosition, textOn } from '../shared/arrangement.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';
import type { RingView } from '../shared/controlSurface/ring.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import { countdownLabel } from '../shared/quantize.ts';
import { clipProgress, type ColumnState, columnState, runProgress } from '../shared/sessionColumn.ts';
import { type CellEdit, cellEditOf, cellGestures } from '../shared/sessionEdit.ts';
import { columnCells, isFilled, pressCell, type SessionCell, type SessionRow, sessionRows } from '../shared/sessionGrid.ts';
import type { SamplePlace } from '../shared/sampleClip.ts';
import { pickAudio, readSamples, takeAudioDrops } from '../ui/audioFiles.ts';
import { el } from '../ui/dom.ts';
import { type MenuEntry, showMenu } from '../ui/menu.ts';
import { isTouch } from '../ui/touch.ts';
import { RingFrames } from './rings.ts';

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
	launches: Map<number, ClipLaunchView>;
	lands?: number | undefined;
}

export class SessionGrid {
	readonly root = el('div', 'session');
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	private song: GridSong = { tracks: [], sections: [], lanes: [] };
	private launches = new Map<number, ClipLaunchView>();
	/** The row clicked for each column's launch: a clip that shows in several scenes lights there. */
	private launchRows = new Map<number, number>();
	private readonly rings = new RingFrames();
	private rows: SessionRow[] = [];
	/** The cells by column, then row. */
	private cells: SessionCell[][] = [];
	private sceneButtons: HTMLButtonElement[] = [];
	/** The countdown of whatever waits, in the title of the scenes' column. */
	private waitCount: HTMLElement | undefined;
	private slotCells: HTMLButtonElement[][] = [];
	/** The cell the keys act on; the column after the last part is that of the scenes. */
	private picked = { row: 0, column: 0 };

	constructor(
		private readonly post: (message: FromArrangement) => void,
		/** Shows why a gesture was not done, in the toolbar. */
		private readonly say: (text: string) => void,
	) {
		this.root.tabIndex = -1;
		this.root.addEventListener('keydown', (event) => this.key(event));
		this.root.addEventListener('focusin', (event) => this.pick(event.target));
		takeAudioDrops(
			this.root,
			(event) => this.cellOf(event.target),
			(cell) => this.markDrop(cell),
			(cell, files) => this.addSamples(cell, files),
		);
	}

	/** The keys go to the selected cell from now on. */
	focus(): void {
		(this.button(this.picked) ?? this.root).focus();
	}

	private button({ row, column }: { row: number; column: number }): HTMLButtonElement | undefined {
		return column === this.song.tracks.length ? this.sceneButtons[row] : this.slotCells[row]?.[column];
	}

	/** The cell or the scene button that holds an element. */
	private cellOf(target: EventTarget | null): { row: number; column: number } | undefined {
		const button = target instanceof Element ? target.closest('button') : null;
		for (const [row, cells] of this.slotCells.entries()) {
			const column = [...cells, this.sceneButtons[row]].findIndex((one) => one === button);
			if (button && column >= 0) return { row, column };
		}
		return undefined;
	}

	/** The cell that took the focus, by a key or a click, is the selected one. */
	private pick(target: EventTarget | null): void {
		this.picked = this.cellOf(target) ?? this.picked;
		this.markPicked();
	}

	/** Where audio files over the grid would land. */
	private markDrop(cell: { row: number; column: number } | undefined): void {
		this.grid.querySelector('.drop')?.classList.remove('drop');
		if (cell) this.button(cell)?.classList.add('drop');
	}

	/** Audio files as a clip of the cell's part in its scene. On a scene, or beside the cells: as parts of their own. */
	private addSamples(cell: { row: number; column: number } | undefined, files: File[]): void {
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
	}

	/** Builds the grid for a song, then shows `time` on it. */
	draw(song: GridSong, time: GridTime): void {
		this.song = song;
		const { tracks, sections, lanes } = song;
		// The new cells take the place of the one that has the keys.
		const focused = this.root.contains(document.activeElement);
		this.rows = sessionRows(sections, lanes);
		this.cells = tracks.map((_, column) => columnCells(lanes[column], sections, this.rows));
		this.grid.replaceChildren();
		this.grid.style.gridTemplateColumns = `${tracks.map(() => 'var(--col)').join(' ')} var(--scenes)`;
		tracks.forEach((track, column) => {
			const title = this.grid.appendChild(el('div', `title${track.muted ? ' muted' : ''}`, track.name || '(song)'));
			title.title = track.label;
			// A phone has no cursor in sight that would choose the part of the Devices.
			if (isTouch()) title.addEventListener('click', () => this.post({ type: 'devices', chain: column }));
			if (track.color) title.style.setProperty('--track-color', track.color);
		});
		const scenes = this.grid.appendChild(el('div', 'title scenes-title sticky-right', 'Scenes'));
		this.waitCount = scenes.appendChild(el('span', 'count'));
		this.waitCount.title = "Bars and beats until the launch or the edit that waits lands, on the song's Quantization";
		this.slotCells = this.rows.map((_, row) => tracks.map((track, column) => this.slot(track, row, column)));
		this.sceneButtons = [];
		this.slotCells.forEach((cells, row) => {
			for (const cell of cells) this.grid.appendChild(cell);
			this.sceneButtons.push(this.grid.appendChild(this.scene(this.rows[row], row)));
		});
		tracks.forEach((track, index) => this.grid.appendChild(this.status(track, index)));
		this.grid.appendChild(el('div', 'status sticky-right'));
		this.rings.draw(this.grid, tracks.length, this.rows.length);
		this.tick(time);
		this.picked = { row: Math.min(this.picked.row, Math.max(0, this.rows.length - 1)), column: Math.min(this.picked.column, tracks.length) };
		if (focused) this.focus();
		else this.markPicked();
	}

	/** The cells the parts were launched from, also by a control surface. */
	setLaunchRows(rows: [column: number, row: number][]): void {
		this.launchRows = new Map(rows);
	}

	/** The frames of the control surfaces; one that moved is scrolled into sight. */
	setRings(rings: RingView[]): void {
		this.rings.set(rings, this.grid, this.song.tracks.length, this.rows.length);
	}

	private slot(track: ArrangementTrack, row: number, column: number): HTMLButtonElement {
		const cell = this.cells[column]?.[row] ?? { kind: 'empty' };
		const filled = isFilled(cell);
		const slot = el('button', `slot${filled ? ' filled' : ''}${cell.kind === 'code' ? ' code' : ''}${track.muted ? ' muted' : ''}`);
		if (track.color) {
			slot.style.setProperty('--track-color', track.color);
			slot.style.setProperty('--slot-text', textOn(track.color));
		}
		const section = this.rows[row]?.label ?? '';
		if (filled) {
			slot.appendChild(el('span', 'tri'));
			slot.appendChild(el('span', 'label', cell.kind === 'clip' ? cell.key : cell.kind === 'code' ? 'code' : section));
		}
		slot.title = cellTitle(track.name, cell, section, this.rows[row]?.section !== undefined);
		slot.addEventListener('click', () => {
			// Safari gives a clicked button no focus.
			slot.focus();
			this.launchCell(row, column, cell);
		});
		slot.addEventListener('dblclick', () => (cell.kind === 'code' ? this.post({ type: 'openClip', chain: column, bar: 0, generated: true }) : this.addClip(row, column, cell)));
		slot.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			slot.focus();
			showMenu(event.clientX, event.clientY, this.cellMenu(row, column, cell));
		});
		return slot;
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
		scene.appendChild(el('span', 'tri'));
		scene.appendChild(el('span', 'num', String(row + 1)));
		scene.appendChild(el('span', 'label', section.label));
		scene.appendChild(el('span', 'count'));
		scene.title = `Launch ${section.label} (${section.cycles} bars from bar ${section.start + 1}) on the next boundary of the Quantization`;
		scene.addEventListener('click', () => this.post({ type: 'launch', section: row }));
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
	 * cell that loops already stops it, and so does an empty section cell. An empty cell of a part in clip form does
	 * nothing on a click: its double click adds a clip.
	 */
	private launchCell(row: number, column: number, cell: SessionCell): void {
		const current = this.launches.get(column);
		const press = pressCell(cell, row, current, this.launchRows.get(column));
		if (press === 'code') return this.say(`${this.song.tracks[column]?.name ?? 'This part'} is made by code: its clips are read-only. Double click to go to its code`);
		if (press === 'empty' && this.song.lanes[column]?.form === 'clips') return;
		// The cell clicked is where a clip that shows in several scenes lights.
		this.launchRows.set(column, row);
		this.post({ type: 'launchClip', chain: column, row, ...(typeof press === 'object' ? press : {}) });
	}

	/**
	 * A double click on an empty cell: a new empty clip in the part, which takes the part into clip form. In a scene's row
	 * the part plays it in that scene (`draw` over the section, one edit), so it lands in that row.
	 */
	private addClip(row: number, column: number, cell: SessionCell): void {
		if (isFilled(cell)) return;
		const lane = this.song.lanes[column];
		if (!lane?.form) return this.say(`${this.song.tracks[column]?.name ?? 'This part'}: ${lane?.reason ?? 'its clips cannot be edited'}`);
		const index = this.rows[row]?.section;
		const section = index === undefined ? undefined : this.song.sections[index];
		const gesture = section ? { op: 'draw' as const, start: section.start, bars: section.cycles } : { op: 'add' as const };
		this.post({ type: 'clipEdit', chain: column, part: lane.chain, gesture, scenes: true });
	}

	private edit(edit: CellEdit, row: number, column: number): void {
		const lane = this.song.lanes[column];
		const cell = this.cells[column]?.[row];
		if (!lane || !cell) return;
		const index = this.rows[row]?.section;
		const gestures = cellGestures(edit, cell, lane, index === undefined ? undefined : this.song.sections[index]);
		if ('refused' in gestures) return this.say(`${this.song.tracks[column]?.name ?? 'This part'}: ${gestures.refused}`);
		for (const gesture of gestures) this.post({ type: 'clipEdit', chain: column, part: lane.chain, gesture, scenes: true });
	}

	/** An entry of the menu that does what a key does. The keys stay with the cell. */
	private editEntry(label: string, edit: CellEdit, row: number, column: number, disabled = false): MenuEntry {
		return {
			label,
			disabled,
			run: () => {
				this.focus();
				this.edit(edit, row, column);
			},
		};
	}

	private cellMenu(row: number, column: number, cell: SessionCell): MenuEntry[] {
		const index = this.rows[row]?.section;
		const bar = index === undefined ? 0 : (this.song.sections[index]?.start ?? 0);
		const entries: MenuEntry[] = [
			{ label: 'Add a sample...', run: () => void pickAudio().then((files) => files.length && this.addSamples({ row, column }, files)) },
			{ label: 'Devices', run: () => this.post({ type: 'devices', chain: column }) },
		];
		if (cell.kind === 'code') return [{ label: 'Show the code', run: () => this.post({ type: 'openClip', chain: column, bar, generated: true }) }, ...entries];
		const edits = () => [this.editEntry('Cut', 'cut', row, column), this.editEntry('Copy', 'copy', row, column), this.editEntry('Paste', 'paste', row, column), this.editEntry('Delete', 'delete', row, column)];
		if (cell.kind === 'clip') {
			const { key } = cell;
			return [
				{ label: 'Edit the clip', run: () => this.post({ type: 'openClip', chain: column, bar, clip: key }) },
				{ label: 'Rename...', run: () => this.post({ type: 'clipRename', chain: column, key }) },
				'separator',
				...edits(),
				'separator',
				...entries,
			];
		}
		return isFilled(cell) ? [...edits(), 'separator', ...entries] : [{ label: 'New empty clip', run: () => this.addClip(row, column, cell) }, this.editEntry('Paste', 'paste', row, column), 'separator', ...entries];
	}

	private key(event: KeyboardEvent): void {
		const { row, column } = this.picked;
		const cell = this.cells[column]?.[row];
		const rename = event.key === 'F2' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r');
		const edit = cellEditOf(event);
		if (rename && cell?.kind === 'clip') this.post({ type: 'clipRename', chain: column, key: cell.key });
		else if (edit && cell) this.edit(edit, row, column);
		else return this.moveFocus(event, row, column);
		event.preventDefault();
	}

	/** Arrows move between slots and scene buttons, Enter launches (a button does that by itself). */
	private moveFocus(event: KeyboardEvent, row: number, column: number): void {
		const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
		const move = moves[event.key];
		if (!move) return;
		event.preventDefault();
		const r = Math.min(this.slotCells.length - 1, Math.max(0, row + move[0]));
		const c = Math.min(this.song.tracks.length, Math.max(0, column + move[1]));
		this.picked = { row: r, column: c };
		this.focus();
	}

	/** The playing scene and cells, what waits with its countdown, and the progress of what plays. Each frame while playing. */
	tick(time: GridTime): void {
		this.launches = time.launches;
		const { position, queued, lands } = time;
		if (this.waitCount) this.waitCount.textContent = lands !== undefined && position !== undefined && lands > position ? countdownLabel(lands - position) : '';
		const scene = position === undefined ? -1 : sectionAt(this.song.sections, position);
		this.sceneButtons.forEach((button, row) => {
			button.classList.toggle('playing', row === scene && !this.launches.size);
			button.classList.toggle('queued', row === queued?.section);
			const count = button.querySelector('.count') as HTMLElement | null;
			if (!count) return;
			count.textContent = row === queued?.section && position !== undefined ? countdownLabel(queued.at - position) : '';
		});
		this.song.tracks.forEach((_, column) => {
			const own = this.launches.get(column);
			const state = columnState(this.cells[column] ?? [], { scene, position, queuedScene: queued?.section, own, ownRow: this.launchRows.get(column) });
			this.tickColumn(column, state, position);
		});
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
		if (lane && cell?.kind === 'clip') return clipProgress(lane, cell.key, own, position, this.song.sections);
		if (lane?.generated) return runProgress(lane, position, this.song.sections);
		const index = this.rows[row]?.section;
		const section = index === undefined ? undefined : this.song.sections[index];
		if (!section) return 0;
		const into = own && position >= own.at ? (position - own.at) % section.cycles : songPosition(position, this.song.sections) - section.start;
		return Math.min(1, Math.max(0, into / section.cycles));
	}
}

/** The tooltip of a cell in row `row` (a scene's name, or the key of a row below the scenes). */
function cellTitle(name: string, cell: SessionCell, row: string, scene: boolean): string {
	if (cell.kind === 'code') return `${name} is made by code: its clips are read-only. Double click: go to its code`;
	if (cell.kind === 'clip') return `Clip ${cell.key} of ${name}${scene ? ` in ${row}` : ''}. Click: it loops from the next bar, the other parts go on; click again to stop it. Right click: edit or rename it`;
	if (cell.kind === 'section' && cell.filled) return `${name} in ${row}. Click: ${name} alone loops ${row} from the next bar, the other parts go on; click again to stop it`;
	if (cell.kind === 'section') return `${name} is silent in ${row}. Click: stop ${name} at the next bar. Double click: a new empty clip in ${row}`;
	return scene ? `Double click: a new empty clip of ${name} in ${row}` : `Double click: a new empty clip of ${name}`;
}

function progressBar(slot: HTMLElement, progress: number): void {
	const bar = (slot.querySelector('.progress') as HTMLElement | null) ?? slot.appendChild(el('span', 'progress'));
	bar.style.width = `${progress * 100}%`;
}
