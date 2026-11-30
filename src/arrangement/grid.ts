// The Session grid of strdltn::Session: parts as columns, sections as rows, a scene button per row. A scene button
// launches the whole row on the next bar line; a cell launches its part alone (it loops that section, the others go
// on), as in Live's Session view. The grid is DOM: few cells, each takes focus and a tooltip.
import { type ArrangementTrack, type FromArrangement, type Lane, playsIn, sectionAt, songPosition, textOn } from '../shared/arrangement.ts';
import type { ClipLaunchView } from '../shared/clipLaunch.ts';
import type { ArrangementSection } from '../shared/controls.ts';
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

interface ColumnState {
	/** The row that plays, -1 for none. */
	playing: number;
	/** The row that waits for its bar; -2 when the part stops at the next bar. */
	queued?: number;
	launched: boolean;
}

export class SessionGrid {
	readonly root = el('div', 'session');
	private readonly grid = this.root.appendChild(el('div', 'grid'));
	private song: GridSong = { tracks: [], sections: [], lanes: [] };
	private launches = new Map<number, ClipLaunchView>();
	private sceneButtons: HTMLButtonElement[] = [];
	private slotCells: HTMLButtonElement[][] = [];

	constructor(private readonly post: (message: FromArrangement) => void) {
		this.root.tabIndex = -1;
	}

	/** Builds the grid for a song, then shows `time` on it. */
	draw(song: GridSong, time: GridTime): void {
		this.song = song;
		const { tracks, sections } = song;
		this.grid.replaceChildren();
		this.grid.style.gridTemplateColumns = `${tracks.map(() => 'var(--col)').join(' ')} var(--scenes)`;
		tracks.forEach((track) => {
			const title = this.grid.appendChild(el('div', `title${track.muted ? ' muted' : ''}`, track.name || '(song)'));
			title.title = track.label;
			if (track.color) title.style.setProperty('--track-color', track.color);
		});
		this.grid.appendChild(el('div', 'title scenes-title sticky-right', 'Scenes'));
		this.slotCells = sections.map((section, row) => tracks.map((track, column) => this.slot(track, section, row, column)));
		this.sceneButtons = [];
		sections.forEach((section, row) => {
			for (const cell of this.slotCells[row] ?? []) this.grid.appendChild(cell);
			this.sceneButtons.push(this.grid.appendChild(this.scene(section, row)));
		});
		tracks.forEach((track, index) => this.grid.appendChild(this.status(track, index)));
		this.grid.appendChild(el('div', 'status sticky-right'));
		this.tick(time);
	}

	private slot(track: ArrangementTrack, section: ArrangementSection, row: number, column: number): HTMLButtonElement {
		const filled = playsIn(this.song.lanes[column], row);
		const slot = el('button', `slot${filled ? ' filled' : ''}${track.muted ? ' muted' : ''}`);
		if (track.color) {
			slot.style.setProperty('--track-color', track.color);
			slot.style.setProperty('--slot-text', textOn(track.color));
		}
		if (filled) {
			slot.appendChild(el('span', 'tri'));
			slot.appendChild(el('span', 'label', section.label));
			slot.title = `${track.name} in ${section.label}. Click: ${track.name} alone loops ${section.label} from the next bar, the other parts go on; click again to stop it`;
		} else slot.title = `${track.name} is silent in ${section.label}. Click: stop ${track.name} at the next bar`;
		slot.addEventListener('click', () => this.launchCell(row, column, filled));
		slot.addEventListener('keydown', (event) => this.moveFocus(event, row, column));
		return slot;
	}

	private scene(section: ArrangementSection, row: number): HTMLButtonElement {
		const scene = el('button', 'scene sticky-right');
		scene.appendChild(el('span', 'tri'));
		scene.appendChild(el('span', 'num', String(row + 1)));
		scene.appendChild(el('span', 'label', section.label));
		scene.appendChild(el('span', 'count'));
		scene.title = `Launch ${section.label} (${section.cycles} bars from bar ${section.start + 1}) on the next bar`;
		scene.addEventListener('click', () => this.post({ type: 'launch', section: row }));
		scene.addEventListener('keydown', (event) => this.moveFocus(event, row, this.song.tracks.length));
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
	 * A cell: as Live's clip launch, the part loops that section from the next bar line and the others go on. The cell
	 * that loops already stops it, and so does an empty cell.
	 */
	private launchCell(row: number, column: number, filled: boolean): void {
		const current = this.launches.get(column);
		if (!filled || current?.section === row) this.post({ type: 'launchClip', chain: column });
		else this.post({ type: 'launchClip', chain: column, section: row });
	}

	/** Arrows move between slots and scene buttons, Enter launches (a button does that by itself). */
	private moveFocus(event: KeyboardEvent, row: number, column: number): void {
		const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
		const move = moves[event.key];
		if (!move) return;
		event.preventDefault();
		const r = Math.min(this.song.sections.length - 1, Math.max(0, row + move[0]));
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
			const count = button.querySelector('.count') as HTMLElement;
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

	/** What a column plays now and what waits: its own launch, else the song's section and scene. */
	private columnState(column: number, scene: number, time: GridTime): ColumnState {
		const own = this.launches.get(column);
		if (!own) return { playing: scene, ...(time.queued ? { queued: time.queued.section } : {}), launched: false };
		if (time.position !== undefined && time.position >= own.at) return { playing: own.section ?? -1, launched: true };
		return { playing: scene, queued: own.section ?? -2, launched: true };
	}

	/** How far into its loop or section the cell that plays is, 0 to 1. */
	private cellProgress(column: number, row: number, position: number): number {
		const section = this.song.sections[row];
		if (!section) return 0;
		const own = this.launches.get(column);
		const into = own && position >= own.at ? (position - own.at) % section.cycles : songPosition(position, this.song.sections) - section.start;
		return Math.min(1, Math.max(0, into / section.cycles));
	}
}

function progressBar(slot: HTMLElement, progress: number): void {
	const bar = (slot.querySelector('.progress') as HTMLElement | null) ?? slot.appendChild(el('span', 'progress'));
	bar.style.width = `${progress * 100}%`;
}
