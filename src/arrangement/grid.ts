// The Session grid of strdltn::Session: parts as columns, sections as rows, a scene button per row. A scene button
// launches the whole row on the next bar line; a cell launches its part alone (it loops that section, the others go
// on), as in Live's Session view. A part in clip form (src/shared/partClips.ts) has one cell per clip: a click launches
// that clip, a double click on an empty cell adds one, F2 or Ctrl+R renames one. A part made by code has one read-only
// cell, whose double click goes to its code. The grid is DOM: few cells, each takes focus and a tooltip.
import { type ArrangementTrack, type FromArrangement, type Lane, sectionAt, songPosition, textOn } from '../shared/arrangement.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import { cellOf, clipColumnState, clipProgress, codeColumnState, type ColumnState, gridRows, runProgress, type SessionCell } from '../shared/sessionColumn.ts';
import { el } from '../ui/dom.ts';

export interface GridSong {
	tracks: ArrangementTrack[];
	sections: ArrangementSection[];
	lanes: Lane[];
}

/** What changes while the song plays: where it is, the scene that waits, the parts launched by hand (by column). */
export interface GridTime {
	position: number | undefined;
	queued?: { section: number; at: number };
	launches: Map<number, ClipLaunchView>;
}

export class SessionGrid {
	readonly root = el('div', 'session');
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	private song: GridSong = { tracks: [], sections: [], lanes: [] };
	private launches = new Map<number, ClipLaunchView>();
	private sceneButtons: HTMLButtonElement[] = [];
	private slotCells: HTMLButtonElement[][] = [];

	constructor(
		private readonly post: (message: FromArrangement) => void,
		/** Shows why a gesture was not done, in the toolbar. */
		private readonly say: (text: string) => void,
	) {
		this.root.tabIndex = -1;
	}

	/** Builds the grid for a song, then shows `time` on it. */
	draw(song: GridSong, time: GridTime): void {
		this.song = song;
		const { tracks, sections, lanes } = song;
		const rows = gridRows(sections, lanes);
		this.grid.replaceChildren();
		this.grid.style.gridTemplateColumns = `${tracks.map(() => 'var(--col)').join(' ')} var(--scenes)`;
		tracks.forEach((track) => {
			const title = this.grid.appendChild(el('div', `title${track.muted ? ' muted' : ''}`, track.name || '(song)'));
			title.title = track.label;
			if (track.color) title.style.setProperty('--track-color', track.color);
		});
		this.grid.appendChild(el('div', 'title scenes-title sticky-right', 'Scenes'));
		this.slotCells = Array.from({ length: rows }, (_, row) => tracks.map((track, column) => this.slot(track, row, column)));
		this.sceneButtons = [];
		this.slotCells.forEach((cells, row) => {
			for (const cell of cells) this.grid.appendChild(cell);
			this.sceneButtons.push(this.grid.appendChild(this.scene(sections[row], row)));
		});
		tracks.forEach((track, index) => this.grid.appendChild(this.status(track, index)));
		this.grid.appendChild(el('div', 'status sticky-right'));
		this.tick(time);
	}

	private slot(track: ArrangementTrack, row: number, column: number): HTMLButtonElement {
		const cell = cellOf(this.song.lanes[column], this.song.sections, row);
		const filled = cell.kind === 'clip' || cell.kind === 'code' || (cell.kind === 'section' && cell.filled);
		const slot = el('button', `slot${filled ? ' filled' : ''}${cell.kind === 'code' ? ' code' : ''}${track.muted ? ' muted' : ''}`);
		if (track.color) {
			slot.style.setProperty('--track-color', track.color);
			slot.style.setProperty('--slot-text', textOn(track.color));
		}
		const section = this.song.sections[row]?.label ?? '';
		if (filled) {
			slot.appendChild(el('span', 'tri'));
			slot.appendChild(el('span', 'label', cell.kind === 'clip' ? cell.key : cell.kind === 'code' ? 'code' : section));
		}
		slot.title = this.cellTitle(track.name, cell, section);
		slot.addEventListener('click', () => this.launchCell(row, column, cell));
		slot.addEventListener('dblclick', () => (cell.kind === 'code' ? this.post({ type: 'openClip', chain: column, bar: 0, generated: true }) : this.addClip(column, cell)));
		slot.addEventListener('keydown', (event) => this.onCellKey(event, row, column, cell));
		return slot;
	}

	private cellTitle(name: string, cell: SessionCell, section: string): string {
		if (cell.kind === 'code') return `${name} is made by code: its clips are read-only. Double click: go to its code`;
		if (cell.kind === 'clip') return `Clip ${cell.key} of ${name}. Click: it loops from the next bar, the other parts go on; click again to stop it. Double click in the Arrangement edits it; F2 renames it`;
		if (cell.kind === 'section' && cell.filled) return `${name} in ${section}. Click: ${name} alone loops ${section} from the next bar, the other parts go on; click again to stop it`;
		if (cell.kind === 'section') return `${name} is silent in ${section}. Click: stop ${name} at the next bar. Double click: a new empty clip`;
		return `Double click: a new empty clip of ${name}`;
	}

	private scene(section: ArrangementSection | undefined, row: number): HTMLButtonElement {
		const scene = el('button', 'scene sticky-right');
		scene.addEventListener('keydown', (event) => this.moveFocus(event, row, this.song.tracks.length));
		if (!section) {
			scene.disabled = true;
			return scene;
		}
		scene.appendChild(el('span', 'tri'));
		scene.appendChild(el('span', 'num', String(row + 1)));
		scene.appendChild(el('span', 'label', section.label));
		scene.appendChild(el('span', 'count'));
		scene.title = `Launch ${section.label} (${section.cycles} bars from bar ${section.start + 1}) on the next bar`;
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
		if (cell.kind === 'code') return this.say(`${this.song.tracks[column]?.name ?? 'This part'} is made by code: its clips are read-only. Double click to go to its code`);
		if (cell.kind === 'clip') {
			if (current?.clip === cell.key) this.post({ type: 'launchClip', chain: column });
			else this.post({ type: 'launchClip', chain: column, clip: cell.key });
			return;
		}
		if (cell.kind === 'empty' && this.song.lanes[column]?.form === 'clips') return;
		const filled = cell.kind === 'section' && cell.filled;
		if (!filled || current?.section === row) this.post({ type: 'launchClip', chain: column });
		else this.post({ type: 'launchClip', chain: column, section: row });
	}

	/** A double click on an empty cell: a new empty clip in the part, which takes the part into clip form. */
	private addClip(column: number, cell: SessionCell): void {
		if (cell.kind === 'clip' || (cell.kind === 'section' && cell.filled)) return;
		const lane = this.song.lanes[column];
		if (!lane?.form) return this.say(`${this.song.tracks[column]?.name ?? 'This part'}: ${lane?.reason ?? 'its clips cannot be edited'}`);
		this.post({ type: 'clipEdit', chain: column, gesture: { op: 'add' } });
	}

	private onCellKey(event: KeyboardEvent, row: number, column: number, cell: SessionCell): void {
		const rename = event.key === 'F2' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r');
		if (rename && cell.kind === 'clip') {
			event.preventDefault();
			this.post({ type: 'clipRename', chain: column, key: cell.key });
			return;
		}
		this.moveFocus(event, row, column);
	}

	/** Arrows move between slots and scene buttons, Enter launches (a button does that by itself). */
	private moveFocus(event: KeyboardEvent, row: number, column: number): void {
		const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
		const move = moves[event.key];
		if (!move) return;
		event.preventDefault();
		const r = Math.min(this.slotCells.length - 1, Math.max(0, row + move[0]));
		const c = Math.min(this.song.tracks.length, Math.max(0, column + move[1]));
		(c === this.song.tracks.length ? this.sceneButtons[r] : this.slotCells[r]?.[c])?.focus();
	}

	/** The playing scene and cells, what waits with its countdown, and the progress of what plays. Each frame while playing. */
	tick(time: GridTime): void {
		this.launches = time.launches;
		const { position, queued } = time;
		const scene = position === undefined ? -1 : sectionAt(this.song.sections, position);
		this.sceneButtons.forEach((button, row) => {
			button.classList.toggle('playing', row === scene && !this.launches.size);
			button.classList.toggle('queued', row === queued?.section);
			const count = button.querySelector('.count') as HTMLElement | null;
			if (!count) return;
			// Bars and beats until the launch lands, as "1.3": one bar and three beats.
			if (row === queued?.section && position !== undefined) {
				const left = Math.max(0, queued.at - position);
				count.textContent = `${Math.floor(left)}.${Math.min(3, Math.floor((left % 1) * 4))}`;
			} else count.textContent = '';
		});
		this.song.tracks.forEach((_, column) => this.tickColumn(column, this.columnState(column, scene, time), position));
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

	/** What a column plays now and what waits: its own launch, else the song's section and scene (or clip). */
	private columnState(column: number, scene: number, time: GridTime): ColumnState {
		const own = this.launches.get(column);
		const lane = this.song.lanes[column];
		if (lane?.form === 'clips') return clipColumnState(lane, this.song.sections, own, time.position, time.queued?.section);
		if (lane?.generated) return codeColumnState(lane, this.song.sections, time.position);
		if (!own) return { playing: scene, ...(time.queued ? { queued: time.queued.section } : {}), launched: false };
		if (time.position !== undefined && time.position >= own.at) return { playing: own.section ?? -1, launched: true };
		return { playing: scene, queued: own.section ?? -2, launched: true };
	}

	/** How far into its loop, section or run the cell that plays is, 0 to 1. */
	private cellProgress(column: number, row: number, position: number): number {
		const own = this.launches.get(column);
		const lane = this.song.lanes[column];
		const key = lane?.form === 'clips' ? lane.keys?.[row] : undefined;
		if (lane && key !== undefined) return clipProgress(lane, key, own, position, this.song.sections);
		if (lane?.generated) return runProgress(lane, position, this.song.sections);
		const section = this.song.sections[row];
		if (!section) return 0;
		const into = own && position >= own.at ? (position - own.at) % section.cycles : songPosition(position, this.song.sections) - section.start;
		return Math.min(1, Math.max(0, into / section.cycles));
	}
}

function progressBar(slot: HTMLElement, progress: number): void {
	const bar = (slot.querySelector('.progress') as HTMLElement | null) ?? slot.appendChild(el('span', 'progress'));
	bar.style.width = `${progress * 100}%`;
}
