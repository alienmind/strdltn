// The first two cards of a drum part's Rack. `s("~ cp").bank("RolandTR909")` says "this rhythm of these sounds on this
// drum machine", so its `s` (or `sound`) and `bank` calls are not two text boxes but a pair: a Sequence card (the
// string as an inline step grid, one row per sound, an Euclid row with its ring) and a Drum Rack card (the machine and
// a pad per sound). The grid reads and writes with the step sequencer's own model (steps.ts); a part in clip form shows
// one clip, the one asked for or the one playing (drumScene.ts). A row the string does not play yet is listed in
// `// @drums bd sd hh` above the part: the Sequence shows it from the first click on its pad, before it has a hit. See
// "Drum parts" under "Rack" in doc/ARCHITECTURE.md.
//
// To change the behavior, add a case to drums.test.ts first.
import { type Edits, readChains } from '../chains.ts';
import { type ClipSource, readClipSource } from '../clip.ts';
import { drumBase, type PadMap, padNotes } from '../gmDrums.ts';
import type { PadView } from '../padTaps.ts';
import { findTagComment, tagCommentEdit } from '../tagComment.ts';
import { drumEdits, type DrumRow, type Drums, inDrumOrder, readDrums, ringOf, setEuclid, toggleStep } from '../steps.ts';
import { isRowSoloed, reverseRow, type RowDir, setDir, setLength, setMuted, setRate, setSwing, toggleRowSolo } from '../stepRows.ts';
import { type Cell, copiedRow, doubled, editCell, lengthOnGrid, withRhythm } from './gridRows.ts';
import { type PlayedHit, withPlayed } from './playedHits.ts';
import { quantizedRows } from './quantizedRows.ts';
import { callsHelp } from './help.ts';
import type { FunctionDoc } from '../catalog.ts';
import type { CardHelp, Rack } from './types.ts';

export interface SequenceRow {
	sound: string;
	/** One value a step: 0 off, else the chance it plays. */
	hits: number[];
	velocity?: number[];
	/** The row is an Euclid rhythm: `bd(3,8,2)` or a ring set by hand. */
	euclid?: { k: number; n: number; r: number };
	/** Its own length (`hits.length`) at this many steps a cycle, how it plays and its swing: see DrumRow. */
	rate?: number;
	dir?: DrumRow['dir'];
	swing?: DrumRow['swing'];
	muted?: boolean;
	/** The only row that is heard: the others are muted. */
	soloed?: boolean;
}

export interface DrumPart {
	sequence: {
		/** The call whose string the grid is: `s` or `sound`. */
		call: string;
		/** The string as written, for the folded card. */
		text?: string;
		steps: number;
		rows: SequenceRow[];
		editable: boolean;
		/** Why the grid is read-only: a part built by code, a string that changes from cycle to cycle. */
		reason?: string;
		/** A part in clip form: the clip shown, and every clip of the part. */
		clip?: string;
		clips?: string[];
		/** The part's own notes are off, kept in a comment. */
		off?: boolean;
		help?: CardHelp;
	};
	/** `sounds`: the rows of the Sequence. `kit`: every sound of the drum machine, from the sound list. */
	drumRack: { bank?: string; sounds: string[]; kit?: string[]; help?: CardHelp };
	/** The ids of the chain's cards the pair stands for: the `s` (or `sound`) and `bank` cards. */
	claims: string[];
}

const SOUND_CALLS = ['s', 'sound'];

/** The Sequence and Drum Rack of part `rack` when it is a drum part; `clip` picks a clip of a part in clip form. */
export function readDrumPart(code: string, rack: Rack, clip?: string): DrumPart | undefined {
	const source = readClipSource(code, rack.chain, clip);
	if (source?.kind !== 'drums') return undefined;
	const claims = rack.cards.filter((c) => c.section === 'source' && !c.bypassed && (SOUND_CALLS.includes(c.kind) || c.kind === 'bank' || (c.id === 'source' && SOUND_CALLS.includes(c.title)))).map((c) => c.id);
	const drums = readPartDrums(code, source);
	const strings = source.drumStrings;
	const base = {
		call: source.call ?? 's',
		...(source.literal ? { text: source.literal.text } : strings ? { text: code.slice(strings.from, strings.to) } : {}),
		...(source.clip ? { clip: source.clip, clips: source.clips ?? [] } : {}),
		...(source.off ? { off: true } : {}),
	};
	if ('error' in drums) {
		return { sequence: { ...base, steps: 16, rows: [], editable: false, reason: drums.error }, drumRack: { ...(source.bank ? { bank: source.bank } : {}), sounds: [] }, claims };
	}
	const rows = drums.rows.map((row, i): SequenceRow => {
		const ring = ringOf(drums, i);
		const { sound, hits, velocity, rate, dir, swing, muted } = row;
		return { sound, hits, ...(velocity ? { velocity } : {}), ...(ring.euclid ? { euclid: { k: ring.k, n: ring.n, r: ring.r } } : {}), ...(rate ? { rate } : {}), ...(dir ? { dir } : {}), ...(swing ? { swing } : {}), ...(muted ? { muted } : {}), ...(isRowSoloed(drums, i) ? { soloed: true } : {}) };
	});
	// An empty clip still has the sounds of the other ones on its pads, also when the machine is not in the sound list.
	const others = [...new Set((source.clips ?? []).filter((key) => key !== source.clip).flatMap((key) => clipSounds(code, rack.chain, key)).map(drumBase))];
	return {
		sequence: { ...base, steps: drums.steps, rows, editable: true },
		drumRack: { ...(source.bank ? { bank: source.bank } : {}), sounds: rows.map((r) => r.sound), ...(others.length ? { kit: others } : {}) },
		claims,
	};
}

/** The Sequence has a row for pad `pad`: `bd:3` and `BD` are rows of the pad `bd`, as a pad click takes them out. */
export function padInUse(sounds: readonly string[], pad: string): boolean {
	const base = drumBase(pad);
	return sounds.some((s) => drumBase(s) === base);
}

/** Pads of the Drum Rack card: 4 by 4, as Live shows one page of its Drum Rack. */
export const PADS = 16;

/**
 * The pads: the sounds of the machine, then the Sequence's sounds it has not; every sound in use keeps a pad. A row
 * `bd:3` is played by the kit's `bd` pad, so it gets no second pad.
 */
export function padSounds(drums: { drumRack: Pick<DrumPart['drumRack'], 'sounds' | 'kit'> }): string[] {
	const { sounds, kit = [] } = drums.drumRack;
	const all = [...new Set([...kit, ...sounds.filter((s) => !padInUse(kit, s))])];
	if (all.length <= PADS) return all;
	const used = all.filter((s) => padInUse(sounds, s));
	const spare = all.filter((s) => !used.includes(s)).slice(0, Math.max(0, PADS - used.length));
	return all.filter((s) => used.includes(s) || spare.includes(s)).slice(0, PADS);
}

/** Each pad with the MIDI note that plays it, and whether the pattern has a row for it. */
export function withNotes(shown: string[], sounds: readonly string[], pads: PadMap = {}): PadView[] {
	const notes = padNotes(shown, pads);
	return shown.map((sound, i) => ({ sound, used: padInUse(sounds, sound), ...(notes[i] === undefined ? {} : { note: notes[i] }) }));
}

/** The steps of a made rhythm, in sixteenths, with its ring when it is an Euclid one. */
export interface RowRhythm {
	hits: number[];
	ring?: { k: number; n: number; r: number };
}

type WithoutRow<Change> = Change extends { row: number } ? Omit<Change, 'row'> : never;
type RowChange = Extract<SequenceChange, { row: number }>;
/** A change of the row of a sound, for a hand that knows the sound and not its row. */
export type RowEdit = WithoutRow<SequenceChange>;

/**
 * A cell or a ring of the Sequence, or a pad of the Drum Rack: `pad` turns the sound's row on or off. `length` (a drag
 * on the row), `rate`, `reverse`, `dir`, `swing` and `muted` set how a row plays (stepRows.ts).
 */
export type SequenceChange =
	/** `grid`: the steps of a cycle the step is counted in, when that is not the row's own; `chance`: 0 to 1, in place of on or off; `velocity`: 0 to 1, of this hit. */
	/** `also`: more steps that get the same chance or velocity. */
	| { row: number; step: number; also?: number[]; grid?: number; chance?: number; velocity?: number }
	| { row: number; euclid: { k: number; n: number; r: number } }
	| { row: number; length: number; grid?: number }
	| { row: number; solo: true }
	| { row: number; rhythm: RowRhythm }
	/** Every row twice as long. */
	| { row: number; double: true }
	/** The steps of the row for another sound too. */
	| { row: number; copyTo: string }
	/** Another sample of the same drum: `bd:3`, 0 for `bd`. */
	| { row: number; variation: number }
	| { row: number; rate: number }
	| { row: number; reverse: true }
	| { row: number; dir: RowDir | 'forward' }
	| { row: number; swing: number }
	| { row: number; muted: boolean }
	/** `fresh`: a sound with no row gets one of this length with the change, in one edit. Without it there has to be one. */
	| { sound: string; fresh?: number; edit: RowEdit }
	/** What a hand played over the clip, on a grid of so many steps a cycle. */
	| { hits: PlayedHit[]; grid: number; fresh?: number }
	/** Every hit to the nearest of so many steps a cycle, and swung; `only`: those of one sound. */
	| { quantize: number; swing?: number; only?: string }
	/** No hit in any row. */
	| { empty: true }
	| { pad: string };

/**
 * A cell clicked (on or off) or a ring turned in the Sequence card: the step sequencer's edit of the part's string.
 * `shown`: the rows the card was drawn with. The card can be a moment behind the code, so a clip that is gone, a row that
 * is another sound now and a step past the row's end are refused.
 */
export function sequenceEdits(code: string, chain: number, clip: string | undefined, change: SequenceChange, shown?: readonly { sound: string }[]): Edits {
	const source = readClipSource(code, chain, clip);
	if (source?.kind !== 'drums') return { refused: 'The part plays no drums' };
	if (clip !== undefined && source.clip !== clip) return { refused: `The part has no clip ${clip} now` };
	const drums = readPartDrums(code, source);
	if ('error' in drums) return { refused: drums.error };
	if ('pad' in change) return padEdits(code, chain, source, drums, change.pad);
	if ('hits' in change) return change.hits.every(({ sound }) => SOUND_WORD.test(sound)) ? drumPartEdits(code, source, withPlayed(drums, change.hits, change.grid, change.fresh)) : { refused: 'Not a sound name' };
	if ('quantize' in change) return drumPartEdits(code, source, quantizedRows(drums, change.quantize, change));
	if ('empty' in change) return drumPartEdits(code, source, { ...drums, rows: drums.rows.map(({ sound, hits }) => ({ sound, hits: hits.map(() => 0) })) });
	if ('sound' in change) {
		const next = ofSound(drums, change);
		return next ? drumPartEdits(code, source, next) : { refused: `Not a change of ${change.sound}` };
	}
	const row = drums.rows[change.row];
	if (!row || (shown?.[change.row] && shown[change.row]?.sound !== row.sound)) return { refused: 'No such row' };
	const next = changed(drums, change);
	if (!next) return { refused: 'Not a change of a row' };
	return drumPartEdits(code, source, next);
}

/** The change of the row of a sound, which comes with its first step. */
function ofSound(drums: Drums, { sound, fresh, edit }: Extract<SequenceChange, { sound: string }>): Drums | undefined {
	const at = drums.rows.findIndex((row) => padInUse([row.sound], sound));
	if (at >= 0) return changed(drums, { ...edit, row: at } as RowChange);
	if (fresh === undefined || !SOUND_WORD.test(sound)) return undefined;
	const row = drums.rows.length;
	const next = changed({ ...drums, rows: [...drums.rows, { sound, hits: new Array<number>(drums.steps).fill(0) }] }, { ...edit, row } as RowChange);
	return next && fresh !== drums.steps ? setLength(next, row, fresh) : next;
}

/** With a velocity or a chance the step is there; with neither it goes on at full velocity, or off. */
function cellAfter(now: Cell, { chance, velocity }: { chance?: number; velocity?: number }): Cell {
	if (chance === undefined && velocity === undefined) return { hit: now.hit > 0 ? 0 : 1, velocity: 1 };
	return { hit: chance ?? (now.hit || 1), velocity: velocity ?? now.velocity };
}

/** The drums after a change of one row; undefined when the page sent something that is not one. */
function changed(drums: Drums, change: RowChange): Drums | undefined {
	const { row } = change;
	const whole = (x: unknown): x is number => Number.isInteger(x) && (x as number) > 0;
	if ('step' in change && (change.grid !== undefined || change.chance !== undefined || change.velocity !== undefined)) {
		return [change.step, ...(change.also ?? [])].reduce<Drums | undefined>((next, step) => next && editCell(next, row, step, change.grid, (now) => cellAfter(now, change)), drums);
	}
	if ('rhythm' in change) return withRhythm(drums, row, change.rhythm);
	if ('solo' in change) return toggleRowSolo(drums, row);
	if ('double' in change) return doubled(drums);
	if ('variation' in change) return Number.isInteger(change.variation) && change.variation >= 0 ? { ...drums, rows: drums.rows.map((one, i) => (i === row ? { ...one, sound: `${one.sound.split(':')[0]}${change.variation ? `:${change.variation}` : ''}` } : one)) } : undefined;
	if ('copyTo' in change) return SOUND_WORD.test(change.copyTo) ? copiedRow(drums, row, change.copyTo) : undefined;
	if ('step' in change) return Number.isInteger(change.step) && change.step >= 0 && change.step < (drums.rows[row]?.hits.length ?? 0) ? toggleStep(drums, row, change.step) : undefined;
	if ('euclid' in change) return setEuclid(drums, row, change.euclid.k, change.euclid.n, change.euclid.r);
	if ('length' in change) return !whole(change.length) ? undefined : change.grid === undefined ? setLength(drums, row, change.length) : lengthOnGrid(drums, row, change.length, change.grid);
	if ('rate' in change) return whole(change.rate) ? setRate(drums, row, change.rate) : undefined;
	if ('reverse' in change) return reverseRow(drums, row);
	if ('dir' in change) return ['backward', 'pingpong', 'random', 'forward'].includes(change.dir) ? setDir(drums, row, change.dir === 'forward' ? undefined : change.dir) : undefined;
	if ('swing' in change) return Number.isFinite(change.swing) ? setSwing(drums, row, change.swing) : undefined;
	if ('muted' in change) return setMuted(drums, row, !!change.muted);
	return undefined;
}

/** The drums of a drum part as both editors show them: the rows of the string and the empty ones of `// @drums`, in the order of the drums. */
export function readPartDrums(code: string, source: ClipSource): Drums | { error: string } {
	const drums = withListed(readDrums(source), listedDrums(code, source.chain));
	return 'error' in drums ? drums : inDrumOrder(drums);
}

/** The edit of the part's string for `next`, with `// @drums` kept to its rows without a hit. */
export function drumPartEdits(code: string, source: ClipSource, next: Drums): Edits {
	return withEmptyList(code, source, next, drumEdits(code, source, next));
}

/**
 * The string edit plus `// @drums` set to the rows without a hit: the string drops a row whose last hit goes, so the
 * list is what keeps it in the grid. A row that gets its first hit leaves the list; the list goes when it is empty. One
 * edit list, so the comment and the string are one undo.
 *
 * The clips of a part share the list, and `drums` is only the clip shown. So a listed sound that gets a hit here stays
 * listed while another clip has no hit of it, and one that `drums` does not know stays too, unless it is `removed`.
 */
function withEmptyList(code: string, source: ClipSource, drums: Drums, string: Edits, removed?: string): Edits {
	const { sounds: listed, from } = listedDrums(code, source.chain);
	if ('refused' in string || from < 0) return string;
	const empty = drums.rows.filter((r) => !r.hits.some((h) => h > 0)).map((r) => r.sound);
	const others = (source.clips ?? []).filter((clip) => clip !== source.clip).map((clip) => clipSounds(code, source.chain, clip));
	const kept = listed.filter((sound) => {
		if (removed !== undefined && padInUse([sound], removed)) return false;
		const row = drums.rows.find((r) => padInUse([r.sound], sound));
		return !row || (row.hits.some((h) => h > 0) && others.some((sounds) => !padInUse(sounds, sound)));
	});
	const names = [...listed.filter((s) => kept.includes(s) || empty.includes(s)), ...empty].filter((s, i, all) => all.indexOf(s) === i);
	const comment = tagCommentEdit(code, from, 'drums', names.length ? names.join(' ') : undefined);
	return { edits: [...(comment ? [comment] : []), ...string.edits] };
}

/** The sounds with a hit in one clip of a part. */
function clipSounds(code: string, chain: number, clip: string): string[] {
	const source = readClipSource(code, chain, clip);
	const drums = source && readDrums(source);
	return !drums || 'error' in drums ? [] : drums.rows.map((r) => r.sound);
}

const SOUND_WORD = /^[\w.:#-]+$/;

/** The sounds of `// @drums` above part `chain`, and where the part starts. */
function listedDrums(code: string, chain: number): { sounds: string[]; from: number } {
	const model = readChains(code);
	const from = 'error' in model ? undefined : model.chains[chain]?.from;
	if (from === undefined) return { sounds: [], from: -1 };
	const found = findTagComment(code, from, 'drums');
	return { sounds: found ? found.value.split(/\s+/).filter((s) => SOUND_WORD.test(s)) : [], from };
}

/** The rows of the string, and an empty row for each listed sound the string does not play. */
function withListed(drums: Drums | { error: string }, listed: { sounds: string[] }): Drums | { error: string } {
	if ('error' in drums) return drums;
	const have = new Set(drums.rows.map((r) => drumBase(r.sound)));
	const extra = [...new Set(listed.sounds)].filter((s) => !have.has(drumBase(s))).map((sound) => ({ sound, hits: new Array<number>(drums.steps).fill(0) }));
	return extra.length ? { ...drums, rows: [...drums.rows, ...extra] } : drums;
}

/**
 * A pad clicked: a sound without a row gets one, listed in `// @drums` so it shows before its first hit; a sound with a
 * row loses it, its hits taken out of the string and its name out of the list. The pad `bd` is the row `bd:3` or `BD`
 * too (`drumBase`): the pads are named from the sound list, the string as the hand wrote it.
 */
function padEdits(code: string, chain: number, source: ClipSource, drums: Drums, sound: string): Edits {
	if (!SOUND_WORD.test(sound)) return { refused: `Not a sound name: ${sound}` };
	const { from } = listedDrums(code, chain);
	if (from < 0) return { refused: 'No such part' };
	const on = padInUse(drums.rows.map((r) => r.sound), sound);
	const next = { ...drums, rows: on ? drums.rows.filter((r) => !padInUse([r.sound], sound)) : [...drums.rows, { sound, hits: new Array<number>(drums.steps).fill(0) }] };
	return withEmptyList(code, source, next, on ? drumEdits(code, source, next) : { edits: [] }, on ? sound : undefined);
}

/** The help over the Sequence and Drum Rack titles: what each does, and the reference of `s` (or `sound`) and `bank`. */
export function withDrumHelp(drums: DrumPart, docsOf: readonly FunctionDoc[]): DrumPart {
	const sequence = callsHelp([drums.sequence.call], docsOf, (name) => name, 'Sequence: the rhythm of the part, one row per sound and one cell per step of its string. A click on a cell writes the string.');
	const drumRack = callsHelp(['bank'], docsOf, (name) => name, 'Drum Rack: the drum machine the sounds come from, and a pad per sound. A pad plays its sound.');
	return { ...drums, sequence: { ...drums.sequence, help: sequence }, drumRack: { ...drums.drumRack, help: drumRack } };
}
