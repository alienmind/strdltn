// The titles of the Session's columns, one per part, as Live's track headers: a click selects the part, the keys and the menu
// cut, copy, paste, duplicate, rename and delete it, and a drag moves the column. The host moves the part's code (src/shared/partMove.ts).
import type { ArrangementTrack, FromArrangement } from '../shared/arrangement.ts';
import type { PartKind } from '../shared/emptyPart.ts';
import { type CellPlace, sameCell } from '../shared/sessionBlock.ts';
import { cellEditOf, type GridEdit } from '../shared/sessionEdit.ts';
import { el } from '../ui/dom.ts';
import { type MenuEntry, showMenu } from '../ui/menu.ts';
import { nameBox } from '../ui/nameBox.ts';
import { PlaceDrag } from '../ui/placeDrag.ts';
import { isTouch } from '../ui/touch.ts';

type PartOp = Extract<FromArrangement, { type: 'partEdit' }>['op'];

/** What the titles need of the grid. */
export interface HeadedGrid {
	readonly root: HTMLElement;
	readonly song: { tracks: ArrangementTrack[]; lanes: { chain: string }[] };
	/** The cell or the scene button that holds an element. */
	cellOf(target: EventTarget | null): CellPlace | undefined;
	/** The keys go down into column `column`. */
	enter(column: number): void;
	/** Draws the song that came while a name was typed. */
	drawWaiting(): void;
}

/** The row of the titles, above the first of the cells. */
const TITLES = -1;

export class PartHeads {
	/** A part was copied or cut last, not clips: Paste puts it in, wherever it is asked. */
	holdsPart = false;
	private titles: HTMLElement[] = [];
	private picked = 0;
	/** The column to select once the song comes back with its parts moved. */
	private next: number | undefined;
	private labels = '';

	constructor(
		private readonly grid: HeadedGrid,
		private readonly post: (message: FromArrangement) => void,
	) {
		new PlaceDrag<CellPlace>(grid.root, {
			placeOf: (target) => this.placeOf(target),
			same: sameCell,
			canDrag: ({ row }) => row === TITLES,
			markDrop: (to, from) => this.markDrop(to?.column, from.column),
			markLifted: (place) => this.titles.forEach((title, column) => title.classList.toggle('lifted', column === place?.column)),
			drop: (from, to, copy) => {
				const before = to.column > from.column ? to.column + 1 : to.column;
				this.edit(copy ? 'duplicate' : 'move', from.column, Math.min(before, this.titles.length));
			},
		});
		grid.root.addEventListener('contextmenu', (event) => {
			// Beside the cells: a paste puts the part last.
			if (event.defaultPrevented || !(event.target instanceof Element) || event.target.closest('button, input')) return;
			event.preventDefault();
			showMenu(event.clientX, event.clientY, [{ label: 'Paste part', run: () => this.paste(this.titles.length) }, 'separator', ...this.newParts()]);
		});
	}

	private placeOf(target: EventTarget | null): CellPlace | undefined {
		const title = target instanceof Element ? target.closest('.title') : null;
		const column = this.titles.findIndex((one) => one === title);
		return title && column >= 0 ? { row: TITLES, column } : this.grid.cellOf(target);
	}

	/** The titles of the parts, in the first row of the grid. */
	draw(into: HTMLElement): void {
		this.titles = this.grid.song.tracks.map((track, column) => into.appendChild(this.title(track, column)));
		const labels = this.grid.song.tracks.map((track) => track.label).join('\n');
		// A picture of the clips can come before the text with the parts moved.
		const picked = labels === this.labels ? this.picked : (this.next ?? this.picked);
		if (labels !== this.labels) this.next = undefined;
		this.labels = labels;
		this.picked = Math.max(0, Math.min(picked, this.titles.length - 1));
	}

	private title(track: ArrangementTrack, column: number): HTMLElement {
		const title = el('div', `title part${track.muted ? ' muted' : ''}`, track.name || '(song)');
		title.title = `${track.label}. Drag it to move the part. Click it, then Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+D or Delete for the whole part, Ctrl+R for its name, Ctrl+Left and Right to move it. Right click: more`;
		title.tabIndex = -1;
		if (track.color) title.style.setProperty('--track-color', track.color);
		// A phone has no cursor in sight that would choose the part of the Devices.
		if (isTouch()) title.addEventListener('click', () => this.post({ type: 'devices', chain: column }));
		title.addEventListener('focus', () => {
			this.picked = column;
			if (!isTouch()) this.post({ type: 'devices', chain: column, quiet: true });
		});
		title.addEventListener('keydown', (event) => this.key(event, column));
		title.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			this.select(column);
			showMenu(event.clientX, event.clientY, this.menu(column));
		});
		return title;
	}

	/** Whether a title has the keys. */
	get focused(): boolean {
		return this.titles.some((title) => title === document.activeElement);
	}

	select(column = this.picked): void {
		this.titles[column]?.focus();
	}

	private markDrop(column: number | undefined, from: number): void {
		this.titles.forEach((title, i) => {
			title.classList.toggle('drop-left', i === column && i < from);
			title.classList.toggle('drop-right', i === (column === undefined ? undefined : Math.min(column, this.titles.length - 1)) && i > from);
		});
	}

	/** Column `column` cut, copied, moved in front of column `before`... */
	private edit(op: PartOp, column: number, before?: number): void {
		const part = this.grid.song.lanes[column]?.chain;
		if (op === 'cut' || op === 'copy') this.holdsPart = true;
		if (before !== undefined) this.next = op === 'move' && before > column ? before - 1 : before;
		this.post({ type: 'partEdit', op, column, ...(part === undefined ? {} : { part }), ...(before === undefined ? {} : { before }) });
	}

	/** The copied part in front of column `before`. */
	paste(before: number): void {
		this.next = before;
		this.post({ type: 'partEdit', op: 'paste', column: before, before });
	}

	/** The menu of `+ Part`. */
	newParts(): MenuEntry[] {
		return [
			{ label: 'New drum part', run: () => this.add('drums') },
			{ label: 'New melody part', run: () => this.add('melody') },
			{ label: 'New audio part (microphone)', run: () => this.add('audio') },
			{ label: 'Pick a sound in the Browser...', run: () => this.post({ type: 'addPart' }) },
		];
	}

	/** An empty part behind the others. A title has the keys, so the new one gets them when the song comes back. */
	private add(kind: PartKind): void {
		this.select();
		this.next = this.titles.length;
		this.post({ type: 'partEdit', op: 'new', column: this.titles.length, kind });
	}

	private run(edit: GridEdit, column: number): void {
		if (edit === 'paste') this.paste(column);
		else this.edit(edit, column, edit === 'duplicate' ? column + 1 : undefined);
	}

	/** The name of a part, typed over its title. */
	private rename(column: number): void {
		const title = this.titles[column];
		const track = this.grid.song.tracks[column];
		const part = this.grid.song.lanes[column]?.chain;
		if (!title?.parentElement || !track) return;
		const place = { left: title.offsetLeft, top: title.offsetTop + 2, width: title.offsetWidth };
		nameBox(title.parentElement, place, track.name, (name) => {
			this.post({ type: 'partEdit', op: 'rename', column, name, ...(part === undefined ? {} : { part }) });
			return true;
		}, { says: 'Name of the part', closed: () => this.grid.drawWaiting() });
	}

	private key(event: KeyboardEvent, column: number): void {
		const edit = cellEditOf(event);
		const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
		const to = column + by;
		if (edit) this.run(edit, column);
		else if (event.key.toLowerCase() === 'r' && (event.ctrlKey || event.metaKey)) this.rename(column);
		else if (by && (event.ctrlKey || event.metaKey)) {
			if (to >= 0 && to < this.titles.length) this.edit('move', column, by < 0 ? to : to + 1);
		} else if (by) this.select(to);
		else if (event.key === 'ArrowDown') this.grid.enter(column);
		else if (event.key === 'Enter') this.post({ type: 'devices', chain: column });
		else return;
		event.preventDefault();
		// Else the keys of the cells act too, and VS Code runs its own command for the same keys.
		event.stopPropagation();
	}

	private menu(column: number): MenuEntry[] {
		// The menu had the keys: they go back to the title, which keeps them when the song comes back.
		const on = (run: () => void) => () => {
			this.select(column);
			run();
		};
		const entry = (label: string, edit: GridEdit): MenuEntry => ({ label, run: on(() => this.run(edit, column)) });
		const last = this.titles.length - 1;
		return [
			entry('Cut part', 'cut'),
			entry('Copy part', 'copy'),
			entry('Paste part here', 'paste'),
			entry('Duplicate part', 'duplicate'),
			entry('Delete part', 'delete'),
			{ label: 'Rename', run: on(() => this.rename(column)) },
			'separator',
			{ label: 'Move left', disabled: column === 0, run: on(() => this.edit('move', column, column - 1)) },
			{ label: 'Move right', disabled: column === last, run: on(() => this.edit('move', column, column + 2)) },
			'separator',
			{ label: 'Devices', run: () => this.post({ type: 'devices', chain: column }) },
		];
	}
}
