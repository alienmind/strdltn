// The clips of the Session under the pads of a control surface with Delete, Duplicate or Select held. The gestures are those
// of the Session's own keys (src/shared/sessionEdit.ts), written by the Arrangement as one edit.
import { notices } from '#host';
import type { ArrangementSection } from '../shared/controls';
import type { ClipEdits, ClipPlace } from '../shared/controlSurface/clipPads';
import type { BlockGesture } from '../shared/sessionBlock';
import { type CellEdit, cellGestures } from '../shared/sessionEdit';
import { isFilled } from '../shared/sessionGrid';
import type { Parts } from './parts';

const SLOT = 'hand';

export interface SessionEditsHost {
	/** The part comes under the hand, on this clip when it has one of its own. */
	select(column: number, clip: string | undefined): void;
}

export class SurfaceSessionEdits implements ClipEdits {
	constructor(
		private readonly p: Pick<Parts, 'arrangement'>,
		private readonly host: SessionEditsHost,
	) {}

	private cell({ column, row }: ClipPlace) {
		return this.p.arrangement.session()?.cells[column]?.[row];
	}

	private gestures(edit: CellEdit, place: ClipPlace): BlockGesture[] {
		const song = this.p.arrangement.session();
		const lane = song?.lanes[place.column];
		const cell = this.cell(place);
		const index = song?.rows[place.row]?.section;
		const section: ArrangementSection | undefined = index === undefined ? undefined : song?.sections[index];
		if (!song || !cell) return [];
		const gestures = cellGestures(edit, cell, lane, section);
		if ('refused' in gestures) {
			this.say(`${song.parts[place.column]?.name ?? 'this part'}: ${gestures.refused}`);
			return [];
		}
		return gestures.map((gesture) => ({ chain: place.column, part: lane?.chain, gesture, slot: SLOT }));
	}

	private send(gestures: BlockGesture[]): void {
		if (gestures.length) this.p.arrangement.receive({ type: 'clipBlock', gestures });
	}

	remove(place: ClipPlace): void {
		this.send(this.gestures('delete', place));
	}

	copy(from: ClipPlace, to: ClipPlace): void {
		if (from.column === to.column && from.row === to.row) return;
		const source = this.cell(from);
		const there = this.cell(to);
		// A part of one plain string plays the same in both scenes already.
		if (source?.kind === 'section' && there?.kind === 'section' && isFilled(source) && isFilled(there) && from.column === to.column) return;
		const taken = this.gestures('copy', from);
		if (!taken.length) return this.say('there is no clip on the first pad to copy');
		this.send([...taken, ...this.gestures('paste', to)]);
	}

	select(place: ClipPlace): void {
		const cell = this.cell(place);
		this.host.select(place.column, cell?.kind === 'clip' ? cell.key : undefined);
	}

	private say(text: string): void {
		void notices.hint(`strdltn: ${text}`, 4000);
	}
}
