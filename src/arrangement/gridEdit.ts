// The edits of the Session grid (grid.ts) by key and by menu: on the selected cells, or on whole scenes when the selection
// touches the scenes' column. One cell goes to the host as a gesture, several as one block (src/shared/sessionBlock.ts).
import type { FromArrangement } from '../shared/arrangement.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import { blockCells, type BlockGesture, type CellBlock, type CellPlace, slotOf } from '../shared/sessionBlock.ts';
import { type CellEdit, cellEditOf, cellGestures, type GridEdit } from '../shared/sessionEdit.ts';
import { isFilled, type SessionCell, type SessionRow } from '../shared/sessionGrid.ts';
import type { MenuEntry } from '../ui/menu.ts';
import type { GridSong } from './grid.ts';

/** What the edits need of the grid. */
export interface EditedGrid {
	readonly song: GridSong;
	readonly rows: SessionRow[];
	cellAt(place: CellPlace): SessionCell | undefined;
	block(): CellBlock;
	select(from: CellPlace, to: CellPlace): void;
	addClip(place: CellPlace): void;
	addSamples(place: CellPlace): void;
	rename(place: CellPlace, key: string): void;
	renameScene(row: number): void;
}

/** What a copied block looked like: which slots held a clip, and which of those a part of one plain string. */
interface CopiedBlock {
	slots: { slot: string; row: number; column: number; kind: SessionCell['kind'] | undefined }[];
}

const CODE = 'made by code: its clips are read-only';

export class GridEdits {
	private copied: CopiedBlock | undefined;

	constructor(
		private readonly grid: EditedGrid,
		private readonly post: (message: FromArrangement) => void,
		private readonly say: (text: string) => void,
	) {}

	/** False when the key edits nothing. */
	key(event: KeyboardEvent): boolean {
		const { top: row, left: column } = this.grid.block();
		const ctrl = event.ctrlKey || event.metaKey;
		const cell = this.grid.cellAt({ row, column });
		if (ctrl && event.key.toLowerCase() === 'r' && cell?.kind === 'clip') {
			this.grid.rename({ row, column }, cell.key);
			return true;
		}
		const edit = cellEditOf(event);
		if (edit) this.run(edit);
		return !!edit;
	}

	run(edit: GridEdit): void {
		const block = this.grid.block();
		const columns = this.grid.song.tracks.length;
		if (block.right >= columns && (edit === 'duplicate' || edit === 'delete')) return this.scenes(edit, block);
		const cells = blockCells(block, columns);
		if (edit === 'duplicate') return this.duplicate(block, cells);
		if (edit === 'paste') return this.paste(block);
		const [only] = cells;
		if (cells.length === 1 && only) {
			if (edit !== 'delete') this.copied = undefined;
			return this.one(edit, only);
		}
		if (edit !== 'delete') this.copied = this.look(block, cells);
		this.send(cells.flatMap((place) => this.gestures(edit, place, slotOf(block, place))), edit !== 'delete');
	}

	/** Whole scenes: again below themselves, or out of the song. */
	private scenes(op: 'duplicate' | 'delete', { top, bottom }: CellBlock): void {
		if (this.sectionOf(bottom) === undefined) return this.say('This row is no scene: its clips are played by hand');
		this.post({ type: 'sceneEdit', op, first: top, last: bottom });
		const columns = this.grid.song.tracks.length;
		if (op === 'duplicate') this.grid.select({ row: bottom + 1, column: columns }, { row: bottom + 1 + bottom - top, column: columns });
	}

	/** An empty scene below the selected one, as long as it. */
	addScene(): void {
		const picked = this.sectionOf(this.grid.block().bottom) ? this.grid.block().bottom : this.grid.song.sections.length - 1;
		const section = this.sectionOf(picked);
		if (!section) return this.say('The song has no scenes yet: a double click on a cell makes a clip');
		this.post({ type: 'sceneEdit', op: 'insert', first: picked, last: picked, bars: section.cycles });
		const row = { row: picked + 1, column: this.grid.song.tracks.length };
		this.grid.select(row, row);
	}

	/** The selected scenes, or those of the selected cells, out of the song. */
	removeScenes(): void {
		this.scenes('delete', this.grid.block());
	}

	/** Cells again in the rows below them. */
	private duplicate(block: CellBlock, cells: CellPlace[]): void {
		const height = block.bottom - block.top + 1;
		if (this.sectionOf(block.bottom + height) === undefined) return this.say('There is no scene below to put it in: duplicate the scene, with Ctrl+D on its name');
		const copies = cells.flatMap((place) => this.gestures('copy', place, slotOf(block, place)));
		this.send([...copies, ...this.pastes(this.look(block, cells), { row: block.top + height, column: block.left })], false);
		this.grid.select({ row: block.top + height, column: block.left }, { row: block.bottom + height, column: block.right });
	}

	private paste({ top, left }: CellBlock): void {
		if (!this.copied) return this.one('paste', { row: top, column: left });
		this.send(this.pastes(this.copied, { row: top, column: left }), false);
	}

	/** The copied cells from `to` on, what is over the edge of the grid left out. An empty one empties its cell. */
	private pastes({ slots }: CopiedBlock, to: CellPlace): BlockGesture[] {
		return slots.flatMap(({ slot, row, column, kind }) => {
			const place = { row: to.row + row, column: to.column + column };
			const there = this.grid.cellAt(place);
			if (!there || kind === 'code' || there.kind === 'code') return [];
			// A part of one plain string plays the same in both scenes already.
			if (kind === 'section' && there.kind === 'section' && isFilled(there)) return [];
			return this.gestures(kind ? 'paste' : 'delete', place, slot);
		});
	}

	private look(block: CellBlock, cells: CellPlace[]): CopiedBlock {
		return {
			slots: cells.map((place) => {
				const cell = this.grid.cellAt(place);
				return { slot: slotOf(block, place), row: place.row - block.top, column: place.column - block.left, kind: isFilled(cell) ? cell?.kind : undefined };
			}),
		};
	}

	private gestures(edit: CellEdit, place: CellPlace, slot: string): BlockGesture[] {
		const lane = this.grid.song.lanes[place.column];
		const cell = this.grid.cellAt(place);
		const gestures = lane && cell ? cellGestures(edit, cell, lane, this.sectionOf(place.row)) : [];
		if ('refused' in gestures) {
			if (isFilled(cell)) this.say(`${this.grid.song.tracks[place.column]?.name ?? 'A part'} is left as it is: ${gestures.refused}`);
			return [];
		}
		return gestures.map((gesture) => ({ chain: place.column, part: lane?.chain, gesture, slot }));
	}

	private one(edit: CellEdit, { row, column }: CellPlace): void {
		const lane = this.grid.song.lanes[column];
		const cell = this.grid.cellAt({ row, column });
		if (!lane || !cell) return;
		const gestures = cellGestures(edit, cell, lane, this.sectionOf(row));
		if ('refused' in gestures) return this.say(`${this.grid.song.tracks[column]?.name ?? 'This part'}: ${gestures.refused}`);
		for (const gesture of gestures) this.post({ type: 'clipEdit', chain: column, part: lane.chain, gesture, scenes: true });
	}

	private send(gestures: BlockGesture[], keep: boolean): void {
		if (gestures.length) this.post({ type: 'clipBlock', gestures, ...(keep ? { keep } : {}) });
	}

	private sectionOf(row: number): ArrangementSection | undefined {
		const index = this.grid.rows[row]?.section;
		return index === undefined ? undefined : this.grid.song.sections[index];
	}

	// ---- the menus: what the keys do, and what has no key

	private entry(label: string, edit: GridEdit, disabled = false): MenuEntry {
		return { label, disabled, run: () => this.run(edit) };
	}

	private editEntries(): MenuEntry[] {
		return [this.entry('Cut', 'cut'), this.entry('Copy', 'copy'), this.entry('Paste', 'paste'), this.entry('Duplicate to the scene below', 'duplicate'), this.entry('Delete', 'delete')];
	}

	cellMenu(place: CellPlace): MenuEntry[] {
		const { row, column } = place;
		const cell = this.grid.cellAt(place) ?? { kind: 'empty' };
		const { top, bottom, left, right } = this.grid.block();
		if (top !== bottom || left !== right) return this.editEntries();
		const section = this.sectionOf(row);
		const bar = section?.start ?? 0;
		const more: MenuEntry[] = [
			{ label: 'Add a sample...', run: () => this.grid.addSamples(place) },
			{ label: 'Devices', run: () => this.post({ type: 'devices', chain: column }) },
		];
		if (cell.kind === 'code') return [{ label: 'Show the code', run: () => this.post({ type: 'openClip', chain: column, bar, generated: true }) }, ...more];
		if (!isFilled(cell)) return [{ label: 'New empty clip', run: () => this.grid.addClip(place) }, this.entry('Paste', 'paste'), 'separator', ...more];
		const clip: MenuEntry[] =
			cell.kind === 'clip'
				? [
						{ label: 'Edit the clip', run: () => this.post({ type: 'openClip', chain: column, bar, clip: cell.key }) },
						{ label: 'Rename', run: () => this.grid.rename(place, cell.key) },
						...(section ? [{ label: 'Length...', run: () => this.askLength(place, section) }] : []),
						'separator',
					]
				: [];
		return [...clip, ...this.editEntries(), 'separator', ...more];
	}

	sceneMenu(row: number): MenuEntry[] {
		const { top, bottom } = this.grid.block();
		const many = top !== bottom;
		return [
			{ label: 'New empty scene below', run: () => this.addScene() },
			this.entry(many ? 'Duplicate scenes' : 'Duplicate scene', 'duplicate'),
			...(many ? [] : [{ label: 'Rename', run: () => this.grid.renameScene(row) }]),
			...(many ? [] : [{ label: 'Length...', run: () => this.post({ type: 'sceneEdit', op: 'length', first: row, last: row }) }]),
			this.entry(many ? 'Delete scenes' : 'Delete scene', 'delete'),
			'separator',
			this.entry('Copy its clips', 'copy'),
			this.entry('Paste clips here', 'paste'),
		];
	}

	/** The clip's bars from the scene's first one: it stays inside its scene. */
	private askLength({ column }: CellPlace, { start, cycles }: ArrangementSection): void {
		const lane = this.grid.song.lanes[column];
		const run = lane?.clips.find((clip) => clip.start <= start && start < clip.start + clip.bars);
		if (!lane || !run) return this.say(`This part is ${CODE}`);
		this.post({ type: 'clipLength', chain: column, part: lane.chain, start, bars: Math.min(cycles, run.start + run.bars - start), max: cycles, scenes: true });
	}
}
