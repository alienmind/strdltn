// Note echoes, as Live's Note Echo: `off(1/8, x => x.add(12))` lays a copy of the notes over them, later by the time and
// moved by the semitones. The first cycle of the part's notes is drawn faint, the copies over them in the track color.
// A part whose notes the Rack does not read (drums, code) shows one note a beat.
import { type NoteBlock, offEchoes, readOff } from '../../shared/rack/notePictures.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { pictureCard } from './picture.ts';
import { drawNoteLane } from './noteLane.ts';
import type { RackComponent, RackContext } from './types.ts';

const TITLE = 'What off adds over one cycle: the notes faint, their copy later by the time and moved by the semitones in the track color';
/** One note a beat, when the part's own notes are not known. */
const BEATS = [0, 0.25, 0.5, 0.75].map((start) => ({ start, length: 0.125, pitch: 0 }));

function lane(card: RackCard, ctx: RackContext): { blocks: NoteBlock[]; ghosts: NoteBlock[]; rows: number } {
	const piece = ctx.view.pieces.find((p) => p.card === card.id)?.full ?? '';
	const call = readOff(piece);
	const melody = ctx.view.generator?.kind === 'melody' && ctx.view.generator.notes.length ? ctx.view.generator.notes : BEATS;
	const notes = melody.filter((n) => n.start < 1);
	const time = card.params[0]?.kind === 'literal' || card.params[0]?.kind === 'slider' ? (card.params[0].value ?? 0.25) : (call?.time ?? 0.125);
	const echoes = offEchoes(notes, time, call?.semitones ?? 0);
	const pitches = [...notes, ...echoes].map((n) => n.pitch);
	const low = Math.min(...pitches);
	const block = (n: { start: number; length: number; pitch: number }): NoteBlock => ({ begin: n.start, end: Math.min(1, n.start + n.length), row: n.pitch - low });
	return { blocks: echoes.map(block), ghosts: notes.map(block), rows: Math.max(...pitches) - low + 1 };
}

export const off: RackComponent = {
	method: 'off',
	claims: ['off'],
	draw: (card, ctx) => [pictureCard(card, ctx, 'off', TITLE, (canvas, shown) => drawNoteLane(canvas, lane(shown, ctx))).node],
};
