// The clips of the Session under the pads of a control surface with Delete, Duplicate or Select held. The gestures are those
// of the Session's own keys (src/shared/sessionEdit.ts), written by the Arrangement as one edit.
import type { Song } from '#host';
import type { ArrangementSection } from '../shared/controls';
import type { ClipEdits, ClipPlace, SceneButton } from '../shared/controlSurface/clipPads';
import { columnNow } from '../shared/controlSurface/sessionPads';
import type { TimedSession } from '../shared/controlSurface/songSession';
import { sceneCapture } from '../shared/sceneCapture';
import type { BlockGesture } from '../shared/sessionBlock';
import { type CellEdit, cellGestures } from '../shared/sessionEdit';
import { isFilled } from '../shared/sessionGrid';
import type { Parts } from './parts';

const SLOT = 'hand';

export interface SessionEditsHost {
	/** The part comes under the hand, on this clip when it has one of its own. */
	select(column: number, clip: string | undefined): void;
	say(text: string): void;
	launchScene(section: number): void;
}

export class SurfaceSessionEdits implements ClipEdits {
	constructor(
		private readonly p: Pick<Parts, 'arrangement' | 'mixer'>,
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

	scene(edit: SceneButton, row: number): void {
		const document = this.p.mixer.front();
		const song = this.p.arrangement.session();
		const section = song?.rows[row]?.section;
		if (!document || !song || section === undefined) return this.say('this row is no scene: its clips are played by hand');
		if (edit === 'new') return void this.insert(document, song, song.parts.map(() => -1), section);
		this.p.arrangement.receive({ type: 'sceneEdit', op: edit, first: section, last: section });
	}

	/** All that plays into a new scene below, which goes on; with `without` that part is empty in it. */
	async capture(document: Song, without?: number): Promise<void> {
		const song = this.p.arrangement.session();
		const playing = song?.playing ? song.parts.map((_, column) => columnNow(song, column).playing) : [];
		const sections = playing.map((row) => song?.rows[row]?.section ?? -1);
		const below = Math.max(-1, ...sections);
		if (!song || below < 0) return this.say('nothing plays: a new scene takes the clips that play');
		await this.insert(document, song, sections.map((section, column) => (column === without ? -1 : section)), below, without);
		this.host.launchScene(below + 1);
	}

	/** A scene below scene `below` with the clips each part has in the scene given for it, -1 for none. Part `fresh` gets an empty clip there, for what the hand does next. */
	private async insert(document: Song, song: TimedSession, playing: number[], below: number, fresh?: number): Promise<void> {
		const scene = sceneCapture(playing, below, song);
		if (!scene) return;
		const { writer } = this.p.arrangement;
		await writer.scenes(document, { type: 'sceneEdit', op: 'insert', first: below, last: below, bars: scene.bars });
		const lane = fresh === undefined ? undefined : song.lanes[fresh];
		const { start, cycles } = song.sections[below]!;
		if (fresh !== undefined && lane?.form && !lane.generated) scene.gestures.push({ chain: fresh, part: lane.chain, gesture: { op: 'draw', start: start + cycles, bars: scene.bars } });
		if (scene.gestures.length) await writer.block(document, scene.gestures);
	}

	private say(text: string): void {
		this.host.say(text);
	}
}
