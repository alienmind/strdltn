// A new part with its sound, as a Push adds one: silent, with one clip that lasts the whole song, so a hand can put steps
// or notes in it at once. In a song with sections or clips the part has clips too; in a plain song it is one line.
import { songBars, songSections } from './arrangement.ts';
import { type Edits, readChains } from './chains.ts';
import { readClipSource } from './clip.ts';
import { clipGesture } from './clipEdit.ts';
import { keepScenes, parseArrangement } from './controls.ts';
import { addEmptyPart, type PartKind } from './emptyPart.ts';
import { bankEdits } from './generator.ts';
import { firmwareLoadEdit } from './firmware.ts';
import { type Inserted, insertPlan } from './newPart.ts';
import { partForms } from './partClips.ts';
import { type PartEdit, pastePart } from './partMove.ts';
import { partSoundEdits, readPartSound } from './partSound.ts';
import { songParts } from './songParts.ts';

/** `sound`: what a melody plays. `bank`: the drum machine, none for the sounds Strudel starts with. */
export type NewPart = { kind: 'drums'; bank?: string } | { kind: 'melody'; sound: string; /** The firmware a sound of the FM-1 plays, loaded by a line of its own. */ load?: string } | { kind: 'audio' };

const plain = (part: Exclude<NewPart, { kind: 'audio' }>): { kind: PartKind; text: string } =>
	part.kind === 'drums'
		? { kind: 'drums', text: `$drums: s("~")${part.bank ? `.bank("${part.bank}")` : ''}` }
		: { kind: 'melody', text: `$melody: note("~").s("${part.sound}")` };

/** Whether the song is laid out in bars already: a part of one line would play through all of it with no clip to launch. */
const hasClips = (song: string): boolean => parseArrangement(song).sections.length > 0 || partForms(song).some(({ form }) => form === 'clips');

/** The song with the line that loads the firmware of `part`, when it needs one and has none. */
function loaded(song: string, part: NewPart): string {
	const line = part.kind === 'melody' && part.load ? firmwareLoadEdit(song, part.load) : undefined;
	return line ? song.slice(0, line.offset) + line.text + song.slice(line.offset) : song;
}

export function addPart(before: string, part: NewPart): PartEdit {
	const song = loaded(before, part);
	const model = readChains(song);
	if ('error' in model) return { refused: 'the code does not parse right now' };
	if (part.kind === 'audio') return addEmptyPart(song, 'audio');
	const { kind, text } = plain(part);
	if (!hasClips(song)) {
		const bare = model.chains.find((chain) => chain.bare);
		const code = bare ? `${song.slice(0, bare.from)}$: ${song.slice(bare.from)}` : song;
		return pastePart(code, { label: `$${kind}`, text, needs: [] }, songParts(code).length);
	}
	const empty = addEmptyPart(song, kind);
	if ('refused' in empty) return empty;
	const chain = lastChain(empty.code);
	const total = songBars(songSections(parseArrangement(song).sections));
	const drawn = clipGesture(empty.code, chain, { op: 'draw', start: 0, bars: total }, total);
	if ('refused' in drawn) return drawn;
	return { ...empty, code: keepScenes(song, withSound(drawn.code, chain, part)) };
}

const lastChain = (code: string): number => songParts(code).at(-1)?.chain ?? 0;

function withSound(code: string, chain: number, part: Exclude<NewPart, { kind: 'audio' }>): string {
	const source = readClipSource(code, chain);
	if (!source) return code;
	if (part.kind === 'drums') return part.bank && source.callEnd !== undefined ? `${code.slice(0, source.callEnd)}.bank("${part.bank}")${code.slice(source.callEnd)}` : code;
	const edits = partSoundEdits(readPartSound(code, source), part.sound);
	return 'refused' in edits ? code : edited(code, edits.edits);
}

type Written = Extract<Edits, { edits: unknown }>['edits'];

const edited = (code: string, edits: Written): string =>
	[...edits].sort((a, b) => b.from - a.from).reduce((text, { from, to, insert }) => text.slice(0, from) + insert + text.slice(to), code);

/** A sound or a snippet as it stands in the Browser, at the end of the song. */
export function addLine(song: string, line: Omit<Inserted, 'covered'>): PartEdit {
	const code = edited(song, insertPlan(song, song.length, song.length, { ...line, covered: true }).edits);
	const before = songParts(song).length;
	return { code, order: songParts(code).map((_, column) => (column < before ? column : undefined)) };
}

/** Part `chain` plays what it plays with the kit or the sound of `part`. */
export function swapSound(before: string, chain: number, part: NewPart): PartEdit {
	if (part.kind === 'audio') return { refused: 'an audio part plays what you record' };
	const song = loaded(before, part);
	const source = readClipSource(song, chain);
	if (!source) return { refused: 'this part has no sound of its own' };
	if ((source.kind === 'drums') !== (part.kind === 'drums')) return { refused: `a ${source.kind === 'drums' ? 'drum' : 'melody'} part cannot play that` };
	const edits = part.kind === 'melody' ? partSoundEdits(readPartSound(song, source), part.sound) : part.bank ? bankEdits(song, chain, part.bank) : { refused: 'these drums have no machine to name' };
	return 'refused' in edits ? edits : { code: edited(song, edits.edits), order: songParts(song).map((_, column) => column) };
}
