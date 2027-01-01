// The Drum Rack under the encoders of a control surface: the buttons under the display are its pads, 8 at a time, and
// the encoders set how the row of the picked pad plays. The rows and their changes are those of the Sequence card
// (rack/drums.ts), so a turn writes what a hand on the card writes.
import { findEuclid } from '../euclid.ts';
import { type DrumPart, padInUse, padSounds, type SequenceChange, type SequenceRow } from '../rack/drums.ts';
import { MAX_LENGTH, RATES, ROW_DIRS, rowDir, rowRate, SWINGS } from '../stepRows.ts';
import { type DeviceControl, DRUM_RACK, type LiveValue, PAGE } from './deviceControls.ts';

export interface DrumPad {
	sound: string;
	/** The Sequence has a row for it. */
	used: boolean;
	muted: boolean;
}

export interface DrumView {
	pads: DrumPad[];
	/** The pad whose row the encoders turn. */
	picked: number;
}

const rowOf = (drums: DrumPart, sound: string) => drums.sequence.rows.findIndex((row) => padInUse([row.sound], sound));

/** `sound`: the pad a hand picked. Until then the first one with a row. */
export function drumView(drums: DrumPart, sound: string | undefined): DrumView {
	const pads = padSounds(drums).map((name): DrumPad => {
		const row = drums.sequence.rows[rowOf(drums, name)];
		return { sound: name, used: !!row, muted: !!row?.muted };
	});
	const asked = pads.findIndex((pad) => pad.sound === sound);
	return { pads, picked: asked >= 0 ? asked : Math.max(0, pads.findIndex((pad) => pad.used)) };
}

/** The pads over the buttons under the display on one page. */
export const padsOn = ({ pads }: DrumView, page: number): DrumPad[] => pads.slice(page * PAGE, (page + 1) * PAGE);
export const padPage = ({ picked }: DrumView): number => Math.floor(picked / PAGE);

/** The card name of a pad's controls: two pads never share the place of an encoder. */
const cardOf = (sound: string) => `${DRUM_RACK}/${sound}`;
/** The pad of a control of the Drum Rack; undefined for one of a card. */
export const padOf = (card: string): string | undefined => (card.startsWith(`${DRUM_RACK}/`) ? card.slice(DRUM_RACK.length + 1) : undefined);

const divisors = (n: number) => Array.from({ length: n }, (_, i) => i + 1).filter((d) => n % d === 0);

/** The ring of a row: as written, or the one its hits make. `even`: they make one. */
function ringOf({ euclid, hits }: SequenceRow): { k: number; n: number; r: number; even: boolean } {
	const found = euclid ?? findEuclid(hits.map((hit) => hit > 0));
	return found ? { ...found, even: true } : { k: hits.filter((hit) => hit > 0).length, n: hits.length, r: 0, even: false };
}

/** How the row of pad `sound` plays, in the order of the encoders. None for a pad without a row. */
export function rowControls(drums: DrumPart, sound: string, live: LiveValue): DeviceControl[] {
	const { rows, steps, editable, reason } = drums.sequence;
	const row = rows[rowOf(drums, sound)];
	if (!row) return [];
	const card = cardOf(sound);
	const ring = ringOf(row);
	const silent = row.hits.some((hit) => hit > 0) ? undefined : `${sound} has no hit yet, turn Hits first`;
	const uneven = ring.even ? undefined : 'the steps were set by hand, turn Hits first';
	const control = (param: string, label: string, value: number, def: number, range: DeviceControl['range'], text: (value: number) => string, why?: string): DeviceControl => {
		const now = live(card, { name: param }) ?? value;
		const fixed = editable ? why : (reason ?? 'it is made by code');
		return { card, param, label, value: now, def, range, text: text(now), ...(fixed ? { fixed } : {}) };
	};
	const list = (values: readonly number[]) => ({ min: values[0] ?? 0, max: values.at(-1) ?? 0, values });
	const rates = [...new Set([...RATES, steps, rowRate(row, steps)])].sort((a, b) => a - b);
	const swing = row.swing?.by ?? 0;
	const n = live(card, { name: 'n' }) ?? ring.n;
	return [
		control('length', 'Length', row.hits.length, steps, { min: 1, max: MAX_LENGTH, step: 1 }, String, silent),
		control('rate', 'Rate', rowRate(row, steps), steps, list(rates), String, silent),
		control('dir', 'Direction', ROW_DIRS.indexOf(rowDir(row)), 0, { min: 0, max: ROW_DIRS.length - 1, step: 1 }, (at) => ROW_DIRS[at]?.name ?? '', silent),
		control('swing', 'Swing', swing, 0, list(SWINGS), (by) => (by ? `${Math.round(by * 100)}%` : 'Off'), silent),
		control('k', 'Hits', ring.k, ring.k, { min: 0, max: n, step: 1 }, String),
		control('n', 'Over', ring.n, ring.n, list(divisors(row.hits.length)), String, silent ?? uneven),
		control('r', 'Rotate', ring.r, 0, { min: 0, max: Math.max(1, n - 1), step: 1 }, String, silent ?? uneven),
	];
}

/** What the turned controls of pad `sound` write: one change of the Sequence each, one for the whole ring. */
export function rowChanges(drums: DrumPart, sound: string, turned: ReadonlyMap<string, number>): SequenceChange[] {
	const row = rowOf(drums, sound);
	const now = drums.sequence.rows[row];
	if (!now) return [];
	const changes: SequenceChange[] = [];
	const [length, rate, dir, swing, k, n, r] = ['length', 'rate', 'dir', 'swing', 'k', 'n', 'r'].map((param) => turned.get(param));
	if (k !== undefined || n !== undefined || r !== undefined) {
		const ring = ringOf(now);
		const over = n ?? ring.n;
		changes.push({ row, euclid: { k: Math.min(over, k ?? ring.k), n: over, r: r ?? ring.r } });
	}
	if (rate !== undefined) changes.push({ row, rate });
	if (length !== undefined) changes.push({ row, length });
	if (dir !== undefined) changes.push({ row, dir: ROW_DIRS[dir]?.dir ?? 'forward' });
	if (swing !== undefined) changes.push({ row, swing });
	return changes;
}

/** A row added or taken out, or switched off and on. Undefined: a pad without a row has nothing to switch. */
export function padChange(drums: DrumPart, sound: string, what: 'row' | 'mute'): SequenceChange | undefined {
	if (what === 'row') return { pad: sound };
	const row = rowOf(drums, sound);
	const now = drums.sequence.rows[row];
	return now && { row, muted: !now.muted };
}
