// The model a clip editor draws: the part's string read as notes or drum rows, what the engine played of it, and the
// notices of the toolbar. Pure, so the host (src/extension/clips.ts) only reads the document and writes the edits.
// See "Clip editors" in doc/ARCHITECTURE.md.
import type { ClipSource } from './clip.ts';
import type { ClipModel } from './clipView.ts';
import type { DrumGroup } from './drumScene.ts';
import { LENGTHS, type PlayedNote, readMelody, readScale } from './pianoroll.ts';
import { readSongScale, SONG_SCALE } from './songScale.ts';
import { readPartDrums } from './rack/drums.ts';
import { drumsOnGrid, inDrumOrder, setSteps } from './steps.ts';

export interface ClipModelInput {
	/** The song's file name, for the toolbar. */
	song: string;
	/** The song's text, `\n` line endings. */
	text: string;
	source: ClipSource;
	/** The part's statement in the text, for the title's tooltip. */
	span?: { from: number; to: number };
	from: number;
	/** The cycle of the part's string that plays at `from` (`clipCycle` of partClips.ts for a clip); `from` without it. */
	stringFrom?: number;
	cycles: number;
	played?: PlayedNote[];
	/** Drum rows the editor showed before: they stay, empty, so a row cleared by hand can be filled again. */
	rows: string[];
	/** The step count chosen in the toolbar. */
	steps?: number;
	/** The clip tab follows the playing clip. */
	follow?: boolean;
	/** Drums: every drum part in the scene of song bar `scene`. */
	groups?: DrumGroup[];
	scene?: number;
}

/** The model, and the drum rows the editor shows now (to keep for the next model). */
export function buildClipModel(input: ClipModelInput): { model: ClipModel; rows: string[] } {
	const { source, text, cycles } = input;
	const notices: string[] = [];
	// A read-only part edits no string: what plays after it is no news.
	if (source.transforms.length && !source.reason) notices.push(`after the string: ${source.transforms.map((t) => `.${t}()`).join(' ')}. The grid edits the string; grey notes are what plays besides`);
	if (source.shared && source.shared.parts > 1) notices.push(`the string is in ${source.shared.name}: an edit changes ${source.shared.parts} parts`);
	const scaleSteps = readScale(source.scale);
	if (source.call === 'n' && source.scale && !scaleSteps) notices.push(`scale "${source.scale}" is not one we can name: rows show degrees only`);
	if (source.scalePattern) notices.push('the scale changes (a pattern): rows show degrees only');
	const songScale = readSongScale(text)?.value;
	const base: ClipModel = {
		song: input.song,
		label: source.label,
		name: source.name,
		color: source.color,
		kind: source.kind,
		editable: false,
		notices,
		...(source.bank ? { bank: source.bank } : {}),
		...(source.scale ? { scale: source.scale } : {}),
		...(scaleSteps ? { scaleSteps } : {}),
		...(songScale ? { songScale } : {}),
		...(source.scaleCall?.arg === SONG_SCALE ? { followsSong: true } : {}),
		from: input.from,
		cycles,
		lengths: [...new Set([...LENGTHS, cycles])].sort((a, b) => a - b),
		...(input.played ? { played: input.played } : {}),
		line: input.span ? text.slice(input.span.from, input.span.to) : '',
		...(source.clips ? { clip: source.clip, clips: source.clips, follow: !!input.follow } : {}),
		...(input.groups ? { groups: input.groups, scene: input.scene ?? 0 } : {}),
	};
	if (source.kind === 'melody') return { model: melodyModel(base, input), rows: input.rows };
	return drumsModel(base, input);
}

function melodyModel(base: ClipModel, input: ClipModelInput): ClipModel {
	const melody = readMelody(input.source, input.cycles, input.stringFrom ?? input.from);
	if ('error' in melody) {
		return { ...base, reason: melody.error, melody: { notes: playedNotes(input.played), style: 'names', flats: false, velocityWritable: false, grid: 16 } };
	}
	if (!melody.velocityWritable) base.notices.push('the velocity is set by code: the lane is not written');
	return { ...base, editable: true, melody: { notes: melody.notes, style: melody.style, flats: melody.flats, velocityWritable: melody.velocityWritable, grid: melody.grid } };
}

function drumsModel(base: ClipModel, input: ClipModelInput): { model: ClipModel; rows: string[] } {
	// The rows of `// @drums` too, as the Rack's Sequence shows them: a row added on a pad shows before its first hit.
	let drums = readPartDrums(input.text, input.source);
	if (!('error' in drums) && input.steps && input.steps !== drums.steps) {
		// `hh*8` reads back on 16 steps; shown on the 8 the user chose while no hit is lost.
		const count = (d: { rows: { hits: number[] }[] }) => d.rows.reduce((n, r) => n + r.hits.filter((h) => h > 0).length, 0);
		const moved = setSteps(drums, input.steps);
		if (count(moved) === count(drums)) drums = moved;
	}
	if ('error' in drums) {
		const grid = drumsOnGrid((input.played ?? []).filter((p) => p.sound && p.start >= 0 && p.start < 1).map((p) => ({ begin: p.start, value: p.sound!, chance: 1 })));
		return { model: { ...base, reason: drums.error, drums: 'error' in grid ? { steps: 16, rows: [], merged: false } : { ...grid, merged: false } }, rows: input.rows };
	}
	for (const sound of input.rows) if (!drums.rows.some((r) => r.sound === sound)) drums.rows.push({ sound, hits: new Array(drums.steps).fill(0) });
	return { model: { ...base, editable: true, drums: inDrumOrder(drums) }, rows: drums.rows.map((r) => r.sound) };
}

/** What the engine plays, as notes of a read-only piano roll. */
function playedNotes(played: PlayedNote[] | undefined) {
	return (played ?? []).filter((p) => p.pitch !== undefined).map((p) => ({ start: p.start, length: p.length, pitch: Math.round(p.pitch!), velocity: p.velocity ?? 1, chance: 1 }));
}
