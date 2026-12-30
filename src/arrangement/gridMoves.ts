// The keys of the Session that go further than an arrow or act on the row or the part of the selected cell, with Live's
// own combinations. The keys that edit cells are in gridEdit.ts.
import type { FromArrangement } from '../shared/arrangement.ts';
import type { ArrangementSection } from '../shared/controls.ts';
import type { CellBlock, CellPlace } from '../shared/sessionBlock.ts';
import type { GridSong } from './grid.ts';
import type { GridEdits } from './gridEdit.ts';

export interface MovedGrid {
	readonly song: GridSong;
	readonly rowCount: number;
	readonly picked: CellPlace;
	block(): CellBlock;
	select(from: CellPlace, to: CellPlace): void;
	addClip(place: CellPlace): void;
	renameScene(row: number): void;
	/** The row each part plays now, -1 for none. */
	playing(): number[];
}

export class GridMoves {
	constructor(
		private readonly grid: MovedGrid,
		private readonly edits: GridEdits,
		private readonly post: (message: FromArrangement) => void,
		private readonly say: (text: string) => void,
	) {}

	/** False when the key is none of these. */
	key(event: KeyboardEvent): boolean {
		if (event.altKey) return false;
		const name = event.key.toLowerCase();
		const run = event.ctrlKey || event.metaKey ? this.ctrlKey(name, event.shiftKey) : event.shiftKey ? undefined : this.plainKey(name);
		run?.();
		return !!run;
	}

	private get scenes(): number {
		return this.grid.song.tracks.length;
	}

	private plainKey(name: string): (() => void) | undefined {
		const { picked, rowCount } = this.grid;
		const go = (row: number, column: number) => () => {
			const to = { row: Math.max(0, Math.min(rowCount - 1, row)), column };
			this.grid.select(to, to);
		};
		switch (name) {
			case 'pageup':
				return go(picked.row - 8, picked.column);
			case 'pagedown':
				return go(picked.row + 8, picked.column);
			case 'home':
				return go(picked.row, 0);
			case 'end':
				return go(picked.row, this.scenes);
			case '0':
				return () => this.say('Strudel has no clip that is switched off: Delete takes it out of its scene, F1 to F8 mute a part');
			default:
				return undefined;
		}
	}

	private ctrlKey(name: string, shift: boolean): (() => void) | undefined {
		const { picked } = this.grid;
		const onScene = picked.column === this.scenes;
		if (name === 'i') return shift ? () => this.capture() : () => this.edits.addScene();
		if (name === 'm' && shift && !onScene) return () => this.grid.addClip(picked);
		if (shift) return undefined;
		if (name === 'enter') return () => this.stop();
		if (onScene && name === 'r') return () => this.grid.renameScene(picked.row);
		if (onScene && (name === 'arrowup' || name === 'arrowdown')) return () => this.moveScenes(name === 'arrowup' ? -1 : 1);
		return undefined;
	}

	/** Ctrl+Enter: the part of the cell stops; on a scene every part does. */
	private stop(): void {
		const { picked } = this.grid;
		const columns = picked.column === this.scenes ? this.grid.playing().flatMap((row, column) => (row < 0 ? [] : [column])) : [picked.column];
		for (const chain of columns) this.post({ type: 'launchClip', chain, row: picked.row });
	}

	private sceneAt(row: number): ArrangementSection | undefined {
		return this.grid.song.sections[row];
	}

	/** The selected scenes change places with the one before or after them. */
	private moveScenes(by: 1 | -1): void {
		const { top, bottom } = this.grid.block();
		const other = this.sceneAt(by < 0 ? top - 1 : bottom + 1);
		if (!other || !this.sceneAt(bottom)) return;
		this.moveTo(top, bottom, by < 0 ? top - 1 : bottom + 2);
	}

	/** Scenes `first` to `last` in front of scene `before`; again there with `copy`. */
	moveTo(first: number, last: number, before: number, copy = false): void {
		const [from, end] = [this.sceneAt(first), this.sceneAt(last)];
		const ahead = this.sceneAt(before - 1);
		if (!from || !end) return;
		const at = ahead ? ahead.start + ahead.cycles : 0;
		if (copy) this.post({ type: 'timeEdit', op: 'repeat', from: from.start, to: end.start + end.cycles, at });
		else this.post({ type: 'sceneEdit', op: 'move', first, last, at });
		const row = copy || before <= first ? before : before - (last - first + 1);
		this.grid.select({ row, column: this.scenes }, { row: row + last - first, column: this.scenes });
	}

	/** A new scene below the selected one with the clips that play now. */
	private capture(): void {
		const { song } = this.grid;
		const rows = this.grid.playing();
		if (rows.every((row) => row < 0)) return this.say('Nothing plays: a captured scene holds the clips that play');
		const below = this.sceneAt(this.grid.block().bottom) ? this.grid.block().bottom : song.sections.length - 1;
		const scene = this.sceneAt(below);
		if (!scene) return this.say('The song has no scenes yet');
		const to = scene.start + scene.cycles;
		const gestures = rows.flatMap((row, chain) => {
			const from = this.sceneAt(row);
			const lane = song.lanes[chain];
			if (!from || !lane?.form || lane.generated) return [];
			// Bars behind the new scene have moved by its length.
			const start = from.start < to ? from.start : from.start + scene.cycles;
			return [{ chain, part: lane.chain, gesture: { op: 'place' as const, start, bars: from.cycles, to, newBars: scene.cycles } }];
		});
		this.post({ type: 'sceneEdit', op: 'insert', first: below, last: below, bars: scene.cycles });
		if (gestures.length) this.post({ type: 'clipBlock', gestures });
		this.grid.select({ row: below + 1, column: this.scenes }, { row: below + 1, column: this.scenes });
	}
}
