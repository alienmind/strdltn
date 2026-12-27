// "Render to .mid": the notes a part plays, as the engine's haps, turned into the tracks of a Standard MIDI File. A hap
// with a pitch (`note` as a number or a name, or `freq`) is a note on channel `midichan` or 1; a drum
// sound (`bd`, `tr909_sd`, `hh:3`) is its General MIDI drum note on channel 10. One cycle is one bar of four beats, so
// the tempo is cps * 240 beats per minute. Pure, for the unit tests; the engine only queries. See "MIDI files" in
// doc/ARCHITECTURE.md.
import { laneKey, noteNameToMidi, pitchOf } from './arrangement.ts';
import { isDrumWord } from './clip.ts';
import { drumBase, GM_DRUM_DEFAULT, GM_DRUMS } from './gmDrums.ts';
import { PPQ, type SmfEvent, type SmfTrack, tempo, timeSignature, trackName, writeSmf } from './smf.ts';

/** A hap as the engine sends it: whole begin and end in cycles, and the fields of its value we read. */
export interface RenderHap {
	begin: number;
	end: number;
	value: Record<string, unknown> | string | number;
}

/** One note of a file, in cycles. Velocity 1 to 127, channel 1 to 16. */
export interface MidiNote {
	start: number;
	end: number;
	pitch: number;
	velocity: number;
	channel: number;
}

/** The GM drum note of a sound, or undefined when the sound is no drum word. */
export function drumNote(sound: string): number | undefined {
	if (!isDrumWord(sound) || sound === '~' || sound === '-') return undefined;
	return GM_DRUMS[drumBase(sound)] ?? GM_DRUM_DEFAULT;
}

/** A hap as a note of the file, or undefined when it has no pitch and no drum sound. */
export function hapToNote(hap: RenderHap): MidiNote | undefined {
	const value = typeof hap.value === 'object' && hap.value ? hap.value : undefined;
	const sound = value ? (typeof value.s === 'string' ? value.s : undefined) : typeof hap.value === 'string' && noteNameToMidi(hap.value) === undefined ? hap.value : undefined;
	let pitch: number | undefined;
	let drum = false;
	if (sound !== undefined && drumNote(sound) !== undefined) {
		pitch = drumNote(sound);
		drum = true;
	} else if (value) {
		// `n` alone is no pitch: superdough 1.3.0 plays a synth from `note` or `freq` only (getFrequencyFromValue).
		pitch = pitchOf(value);
	} else if (typeof hap.value === 'number') pitch = hap.value;
	else if (typeof hap.value === 'string') pitch = noteNameToMidi(hap.value);
	if (pitch === undefined || !Number.isFinite(pitch)) return undefined;
	pitch = Math.round(pitch);
	if (pitch < 0 || pitch > 127) return undefined;
	const number = (key: string) => (value && typeof value[key] === 'number' && Number.isFinite(value[key]) ? (value[key] as number) : undefined);
	const level = number('velocity') ?? number('gain') ?? 1;
	const velocity = Math.max(1, Math.min(127, Math.round(Math.max(0, Math.min(1, level)) * 127)));
	const chan = number('midichan');
	const channel = chan !== undefined && chan >= 1 && chan <= 16 ? Math.round(chan) : drum ? 10 : 1;
	// `clip` (and the older `legato`) scales how long a note holds, as superdough plays it.
	const hold = number('clip') ?? number('legato') ?? 1;
	const end = hap.begin + Math.max(0, hap.end - hap.begin) * (hold > 0 ? hold : 1);
	return { start: hap.begin, end, pitch, velocity, channel };
}

/** Ticks of one cycle: four quarter notes. */
export const TICKS_PER_CYCLE = 4 * PPQ;

/**
 * The note on and off events of one track, for notes in [0, cycles). A note that runs past the end stops there. Two
 * notes of the same pitch on the same channel that overlap: the first stops where the second starts (a MIDI note
 * cannot sound twice); of two that start together the louder is kept.
 */
export function noteEvents(notes: MidiNote[], cycles: number): SmfEvent[] {
	const ticks = (c: number) => Math.round(c * TICKS_PER_CYCLE);
	const end = ticks(cycles);
	const list = notes
		.map((n) => ({ ...n, on: ticks(n.start), off: Math.min(end, ticks(n.end)) }))
		.filter((n) => n.on >= 0 && n.on < end)
		.sort((a, b) => a.on - b.on || b.velocity - a.velocity);
	const last = new Map<string, (typeof list)[number]>();
	const kept: typeof list = [];
	for (const note of list) {
		const key = `${note.channel}:${note.pitch}`;
		const before = last.get(key);
		if (before && before.on === note.on) continue;
		if (before && before.off > note.on) before.off = note.on;
		last.set(key, note);
		kept.push(note);
	}
	const events: SmfEvent[] = [];
	for (const n of kept) {
		const off = Math.max(n.on + 1, n.off);
		events.push({ tick: n.on, bytes: [0x90 | (n.channel - 1), n.pitch, n.velocity] });
		events.push({ tick: off, bytes: [0x80 | (n.channel - 1), n.pitch, 0] });
	}
	return events;
}

/** The name of a part's track: its label without `$` and its mute and solo marks; `$#0` is "part 1". */
export function partName(label: string): string {
	const anonymous = /^\$#(\d+)$/.exec(label);
	if (anonymous) return `part ${Number(anonymous[1]) + 1}`;
	if (!label) return 'song';
	return laneKey(label).replace(/^\$/, '') || 'part';
}

/** The labels a whole-song render takes, as the song plays: no muted part, and only the soloed ones when one is. */
export function audibleParts(labels: string[]): string[] {
	const solo = labels.filter((l) => /^S\$/.test(l) && !/^_|_$/.test(l));
	if (solo.length) return solo;
	return labels.filter((l) => !/^_|_$/.test(l));
}

export interface RenderedFile {
	bytes: Uint8Array;
	/** Per part track: its name, and how many notes it holds. */
	tracks: { name: string; notes: number }[];
	/** Haps without a pitch or a drum sound, left out. */
	skipped: number;
}

/** The file of a song: a tempo track (the song's name, tempo, 4/4), then one track per part. */
export function renderMidiFile(song: string, cps: number, cycles: number, parts: { label: string; haps: RenderHap[] }[]): RenderedFile {
	const bpm = (cps > 0 ? cps : 0.5) * 240;
	const tracks: SmfTrack[] = [{ events: [{ tick: 0, bytes: trackName(song) }, { tick: 0, bytes: tempo(bpm) }, { tick: 0, bytes: timeSignature(4, 4) }] }];
	const summary: { name: string; notes: number }[] = [];
	let skipped = 0;
	for (const part of parts) {
		const notes: MidiNote[] = [];
		for (const hap of part.haps) {
			const note = hapToNote(hap);
			if (note) notes.push(note);
			else skipped++;
		}
		const events = noteEvents(notes, cycles);
		const name = partName(part.label);
		tracks.push({ events: [{ tick: 0, bytes: trackName(name) }, ...events] });
		summary.push({ name, notes: events.length / 2 });
	}
	return { bytes: writeSmf(tracks), tracks: summary, skipped };
}

/** `song.strudel` -> `song.mid`, or `song.bass.mid` for one part. */
export function midiFileName(songFile: string, part?: string): string {
	const base = songFile.replace(/\.strudel$/i, '');
	const safe = part ? part.replace(/[^\w.-]+/g, '_') : '';
	return `${base}${safe ? `.${safe}` : ''}.mid`;
}
