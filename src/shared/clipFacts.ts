// What the clip window (src/webview/clipWindow.ts) says of a clip: whose it is, its name, how long it plays, and whether it
// is shown as notes, as steps, as the shape of its sample, or as code. Read from the text again after every edit.
import { isDrumWord, readClipSource } from './clip.ts';
import { type ArrangementSection, parseArrangement } from './controls.ts';
import { songBars, songSections } from './arrangement.ts';
import { loopRuns, partForms, placeRuns, runAt } from './partClips.ts';
import { type SongPart, songParts } from './songParts.ts';

export type ClipLook = 'notes' | 'steps' | 'pads' | 'keys' | 'sample' | 'code';

export interface ClipFacts {
	/** The part's place among the lanes of the Arrangement and the Session, and among the chains of the code. */
	lane: number;
	chain: number;
	part: string;
	name: string;
	/** The part's code. */
	from: number;
	to: number;
	/** The clip's own string in the code, inside its quotes. */
	text?: { from: number; to: number };
	/** The clip's key, for a part in clip form. */
	key?: string;
	/** Where it plays, and the bars it could have at most: its scene's in the Session, else to the song's end. */
	run?: { start: number; bars: number; max: number };
	/** How it is shown first. */
	look: ClipLook;
	/** What the clip editor shows of it, when it can read the part. */
	editor?: 'notes' | 'steps';
	/** The sound of a clip that plays one sample. */
	sound?: string;
}

export interface ClipAsked {
	clip?: string | undefined;
	bar?: number | undefined;
	/** Its part is made by code: only the code can be shown. */
	generated?: boolean | undefined;
	/** Asked for in the Session: the clip is that of one scene. */
	scenes?: boolean | undefined;
}

/** The one sound a clip string plays, when it is no drum: `<vox:2 ~@3>`. */
function sampleOf(text: string): string | undefined {
	const words = new Set(text.match(/[A-Za-z][A-Za-z0-9_]*(?::\d+)?/g) ?? []);
	const [word] = words;
	return words.size === 1 && word && !isDrumWord(word) ? word : undefined;
}

function runOf(code: string, runs: Parameters<typeof loopRuns>[0], asked: ClipAsked, sections: ArrangementSection[]): (ClipFacts['run'] & { key?: string }) | undefined {
	const total = songBars(sections);
	const placed = placeRuns(loopRuns(runs, total));
	const at = asked.bar === undefined ? undefined : runAt(placed, asked.bar);
	const run = at?.key !== undefined && (asked.clip === undefined || asked.clip === at.key) ? at : placed.find((one) => one.key !== undefined && one.key === asked.clip);
	if (!run?.key) return undefined;
	const bar = run === at && asked.bar !== undefined ? asked.bar : run.start;
	const scene = asked.scenes ? sections.find(({ start, cycles }) => bar >= start && bar < start + cycles) : undefined;
	const start = scene ? Math.max(scene.start, run.start) : run.start;
	const end = scene ? scene.start + scene.cycles : total;
	return { key: run.key, start, bars: Math.min(run.start + run.bars, end) - start, max: end - start };
}

function looks(code: string, part: SongPart, key: string | undefined, asked: ClipAsked, texts: { text?: string; sounds: boolean }): Pick<ClipFacts, 'look' | 'editor' | 'sound'> {
	if (asked.generated || part.member !== undefined) return { look: 'code' };
	const sound = texts.sounds && texts.text !== undefined ? sampleOf(texts.text) : undefined;
	const source = readClipSource(code, part.chain, key);
	const editor = source && (source.kind === 'drums' ? 'steps' : 'notes');
	return { look: sound ? 'sample' : (editor ?? 'code'), ...(editor ? { editor } : {}), ...(sound ? { sound } : {}) };
}

/** The clip of lane `lane`, or undefined when there is no such part now. */
export function clipFacts(code: string, lane: number, asked: ClipAsked): ClipFacts | undefined {
	const part = songParts(code)[lane];
	if (!part) return undefined;
	const form = part.member === undefined ? partForms(code)[part.chain] : undefined;
	const clips = form?.form === 'clips' ? form.clips : undefined;
	const run = clips && runOf(code, clips.runs, asked, songSections(parseArrangement(code).sections));
	const key = clips && (run?.key ?? (clips.clips.some((clip) => clip.key === asked.clip) ? asked.clip : undefined));
	const literal = clips ? clips.clips.find((clip) => clip.key === key)?.literal : form?.form === 'plain' ? form.literal : undefined;
	const text = literal?.text;
	const call = clips ? clips.call : form?.form === 'plain' ? form.call : undefined;
	return {
		lane,
		chain: part.chain,
		part: part.key,
		name: part.name,
		from: part.from,
		to: part.to,
		...(literal ? { text: { from: literal.from, to: literal.to } } : {}),
		...(key === undefined ? {} : { key }),
		...(run ? { run: { start: run.start, bars: run.bars, max: run.max } } : {}),
		...looks(code, part, key, asked, { ...(text === undefined ? {} : { text }), sounds: call === 's' || call === 'sound' }),
	};
}

/** The lane of chain `chain` of the code. */
export const laneOfChain = (code: string, chain: number): number => songParts(code).findIndex((part) => part.chain === chain);
