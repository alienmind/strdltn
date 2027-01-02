// The Arrangement view and the Session grid: which part of a song plays in which bar. The engine samples each
// part's pattern after an evaluation (src/webview/main.ts, `sampleActivity`); this file holds everything around that
// which needs no engine: which bars to sample, what a hap counts for, the clips, the geometry of the timeline, and the
// bar a quantized launch lands on. Both sides import it. See "Arrangement view" in doc/ARCHITECTURE.md.
import type { ArrangementSection } from './controls.ts';
import type { AutomationView, Point } from './automation.ts';
import type { ClipLaunchView } from './clipLaunch';
import type { LaunchSettings } from './launchSettings.ts';
import type { ClipGesture } from './clipEdit.ts';
import type { TakeAsk, TakeView } from './audioTake.ts';
import type { PartKind } from './emptyPart.ts';
import type { BlockGesture } from './sessionBlock.ts';
import type { SampleFile, SamplePlace } from './sampleClip.ts';
import type { SongKey } from './songKeys.ts';
import type { RingView } from './controlSurface/ring.ts';
import type { PlacedRun } from './partClips.ts';

/** At most this many bars of one section are queried. A longer section is sampled at even steps. */
export const MAX_SAMPLED_BARS = 256;
/** At most this many bars of the whole song are queried, so a song of 30 parts and 500 bars stays bounded. */
export const MAX_SONG_BARS = 1024;
/** Hits kept per bar for the preview of a clip. The count of the bar is exact; only the drawing is thinned. */
export const MAX_HITS_PER_BAR = 16;
/** Notes kept per clip for its preview. */
export const MAX_CLIP_NOTES = 1024;
/**
 * A song without `arrange()`, `// @length` or selectors says nowhere how long it is: it plays on and on. The
 * Arrangement shows it as one endless section of this many bars, fading out to the right, and its first cut gives it
 * this length (src/shared/runGestures.ts).
 */
export const FALLBACK_BARS = 32;
export const ENDLESS_LABEL = 'Endless';

/** One hap that makes a sound: where in its bar it starts (0 to 1), and its pitch as a MIDI number when it has one. */
export interface Hit {
	t: number;
	p?: number;
}

/** What one part plays in one sampled bar. Bars where it plays nothing are left out. */
export interface BarActivity {
	bar: number;
	count: number;
	hits: Hit[];
}

/** What one part plays, by the label its notes carry: `$kick`, `$#1` for the second `$:`, empty for a bare song. */
export interface ChainActivity {
	chain: string;
	bars: BarActivity[];
	/** The query of this part threw: its lane shows nothing rather than a guess. */
	failed?: boolean;
}

/** What the engine sends after it sampled the parts of an evaluation. */
export interface ActivityReport {
	/** The code that was sampled: the song's text can be newer (keepPreviews.ts). */
	code?: string;
	sections: ArrangementSection[];
	/** The bars that were queried, ascending. */
	sampled: number[];
	chains: ChainActivity[];
	/** How long the sampling took, in milliseconds of work (the yields between slices are not counted). */
	ms: number;
}

/** One clip: a run of bars of one section in which a part plays. */
export interface Clip {
	section: number;
	start: number;
	bars: number;
	/** Hits per bar, 0 to 1 of the busiest bar of the lane. */
	density: number[];
	/** Note positions for a pitched part: x from 0 to 1 over the clip, p a MIDI number. */
	notes: { x: number; p: number }[];
	/** Hits without a pitch (drums), x from 0 to 1 over the clip. */
	ticks: number[];
	pitched: boolean;
	/** A part in clip form: the clip (a key of its object) this run of the selector plays. */
	key?: string;
}

export interface Lane {
	chain: string;
	clips: Clip[];
	/**
	 * How the part's clips are edited: `clips`, the clip form of src/shared/partClips.ts, whose runs are the clips drawn;
	 * `runs`, a selector or mask of another author's form (partRuns.ts), or no form yet, which the first cut writes as a
	 * mask (runGestures.ts); `plain`, one string, edited as `runs`. Without it the lane is read-only for `reason`.
	 */
	form?: 'clips' | 'plain' | 'runs';
	reason?: string;
	/**
	 * The part is made by code (src/shared/generatedClips.ts): its clips are drawn read-only, and a double click on one
	 * goes to the code.
	 */
	generated?: boolean;
	/** The clips of a part in clip form, in the order of its object: the cells of its Session column. */
	keys?: string[];
	/** The part plays whole files: a take can be recorded into its cells (takeClip.ts). */
	audio?: boolean;
	/** The selector's runs do not add up to the song's length: the bars it has. */
	mismatch?: number;
	/** The lowest and highest pitch of the lane's notes, for the preview's vertical scale. */
	low?: number;
	high?: number;
}

/** The sections to show: the song's own, or one endless section of `FALLBACK_BARS` when it has none. */
export function songSections(sections: ArrangementSection[] | undefined): ArrangementSection[] {
	return sections?.length ? sections : [{ label: ENDLESS_LABEL, start: 0, cycles: FALLBACK_BARS }];
}

/** The song's length in bars (one bar is one cycle, as Music Controls count). */
export function songBars(sections: ArrangementSection[]): number {
	const last = sections.at(-1);
	return last ? Math.ceil(last.start + last.cycles) : 0;
}

/**
 * The bars to query. Every bar of a section up to `cap`; a longer section at even steps, its first bar always in. The
 * whole song is held to `songCap`: past it, later sections get no bars and show empty.
 */
export function sampleBars(sections: ArrangementSection[], cap = MAX_SAMPLED_BARS, songCap = MAX_SONG_BARS): number[] {
	const bars: number[] = [];
	for (const section of sections) {
		const first = Math.floor(section.start);
		const count = Math.max(1, Math.ceil(section.cycles));
		const take = Math.min(count, cap);
		for (let i = 0; i < take && bars.length < songCap; i++) bars.push(first + Math.floor((i * count) / take));
	}
	return [...new Set(bars)].sort((a, b) => a - b);
}

/** A hap's value makes a sound: it is an object (or a plain value) and its gain and velocity are not zero. */
export function audible(value: unknown): boolean {
	if (value === undefined || value === null) return false;
	if (typeof value !== 'object') return true;
	const v = value as Record<string, unknown>;
	for (const key of ['gain', 'velocity', 'postgain']) {
		if (typeof v[key] === 'number' && (v[key] as number) <= 0) return false;
	}
	return true;
}

const CHROMA: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ACCIDENTAL: Record<string, number> = { '#': 1, b: -1, s: 1, f: -1 };

/** A note name as Strudel reads it (`noteToMidi` of @strudel/core 1.2.6): `c3` is 48, the octave defaults to 3. */
export function noteNameToMidi(name: string): number | undefined {
	const match = /^([a-gA-G])([#bsf]*)(-?[0-9]*)$/.exec(name);
	if (!match) return undefined;
	// Groups 1 and 2 always take part in a match; group 3 may be empty.
	const [, letter = '', accidentals = '', octaveText = ''] = match;
	const octave = octaveText ? Number(octaveText) : 3;
	const offset = [...accidentals].reduce((sum, char) => sum + (ACCIDENTAL[char] ?? 0), 0);
	return (octave + 1) * 12 + (CHROMA[letter.toLowerCase()] ?? 0) + offset;
}

/** The pitch of a hap's value as a MIDI number: its `note` (number or name) or its `freq`. `n` alone is a sample index, not a pitch. */
export function pitchOf(value: unknown): number | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const v = value as Record<string, unknown>;
	if (typeof v.note === 'number' && Number.isFinite(v.note)) return v.note;
	if (typeof v.note === 'string') return noteNameToMidi(v.note);
	if (typeof v.freq === 'number' && v.freq > 0) return 12 * Math.log2(v.freq / 440) + 69;
	return undefined;
}

/**
 * The hap count of every bar of the song for one part, from the sampled bars. A bar that was not sampled (in a section
 * longer than the cap) counts as the sampled bar before it in the same section.
 */
export function barCounts(sections: ArrangementSection[], sampled: number[], activity: ChainActivity): { counts: number[]; hits: (Hit[] | undefined)[] } {
	const total = songBars(sections);
	const counts = new Array<number>(total).fill(0);
	const hits = new Array<Hit[] | undefined>(total).fill(undefined);
	const byBar = new Map(activity.bars.map((bar) => [bar.bar, bar]));
	const sampledSet = new Set(sampled);
	for (const section of sections) {
		const first = Math.floor(section.start);
		const end = Math.min(total, Math.ceil(section.start + section.cycles));
		let standIn: number | undefined;
		for (let bar = first; bar < end; bar++) {
			if (sampledSet.has(bar)) standIn = bar;
			const source = standIn === undefined ? undefined : byBar.get(standIn);
			counts[bar] = source?.count ?? 0;
			hits[bar] = source?.hits;
		}
	}
	return { counts, hits };
}

/** What a part plays in bars `start` to `stop`, as a clip with its preview; `low` and `high` widen to its pitches. */
function spanClip(counts: number[], hits: (Hit[] | undefined)[], peak: number, span: { section: number; start: number; stop: number }, range: { low: number; high: number }): Clip {
	const { start, stop } = span;
	const length = Math.max(1, stop - start);
	const notes: { x: number; p: number }[] = [];
	const ticks: number[] = [];
	for (let b = start; b < stop; b++) {
		for (const hit of hits[b] ?? []) {
			const x = (b - start + hit.t) / length;
			if (hit.p === undefined) {
				ticks.push(x);
				continue;
			}
			notes.push({ x, p: hit.p });
			range.low = Math.min(range.low, hit.p);
			range.high = Math.max(range.high, hit.p);
		}
	}
	const stride = Math.ceil(notes.length / MAX_CLIP_NOTES);
	const tickStride = Math.ceil(ticks.length / MAX_CLIP_NOTES);
	return {
		section: span.section,
		start,
		bars: stop - start,
		density: counts.slice(start, stop).map((count) => count / peak),
		notes: stride > 1 ? notes.filter((_, i) => i % stride === 0) : notes,
		ticks: tickStride > 1 ? ticks.filter((_, i) => i % tickStride === 0) : ticks,
		pitched: notes.length > 0,
	};
}

/**
 * The lanes and their clips: one clip per section a part plays in, from its first playing bar of the section to its
 * last. A clip holds its rests, as a clip in Live does: a singer every other bar is one clip, not twenty (12-video's
 * vocals were 49 clips of one bar before). The section is the boundary, so the Session grid has one cell per clip.
 */
export function buildLanes(report: ActivityReport): Lane[] {
	const { sections, sampled } = report;
	return report.chains.map((activity) => {
		const { counts, hits } = barCounts(sections, sampled, activity);
		const peak = Math.max(1, ...counts);
		const clips: Clip[] = [];
		const range = { low: Infinity, high: -Infinity };
		sections.forEach((section, index) => {
			const first = Math.floor(section.start);
			const end = Math.min(counts.length, Math.ceil(section.start + section.cycles));
			let start = first;
			while (start < end && !counts[start]) start++;
			if (start >= end) return;
			let stop = end;
			while (!counts[stop - 1]) stop--;
			clips.push(spanClip(counts, hits, peak, { section: index, start, stop }, range));
		});
		return { chain: activity.chain, clips, ...(range.low <= range.high ? { low: range.low, high: range.high } : {}) };
	});
}

/**
 * The lane of a part in clip form: one clip per run of its selector that plays a clip, exactly as long as the run,
 * with the preview of what the engine sampled there (none before a sampling).
 */
export function runLane(chain: string, runs: readonly PlacedRun[], sections: ArrangementSection[], sampled: number[], activity: ChainActivity | undefined): Lane {
	const { counts, hits } = activity ? barCounts(sections, sampled, activity) : { counts: [], hits: [] };
	const peak = Math.max(1, ...counts);
	const range = { low: Infinity, high: -Infinity };
	const clips = runs.flatMap((run) => {
		if (!run.key) return [];
		const section = Math.max(0, sections.findIndex((s) => run.start >= s.start && run.start < s.start + s.cycles));
		return [{ ...spanClip(counts, hits, peak, { section, start: run.start, stop: run.start + run.bars }, range), key: run.key }];
	});
	return { chain, clips, ...(range.low <= range.high ? { low: range.low, high: range.high } : {}) };
}

/** Where the song is, in bars from its start: the scheduler counts on past the end, and `arrange()` loops. */
export function songPosition(cycle: number, sections: ArrangementSection[]): number {
	const length = songBars(sections);
	if (!Number.isFinite(cycle) || cycle < 0) return 0;
	return length > 0 ? cycle % length : cycle;
}

/** The section that plays at `cycle` (after the loop is taken off), or -1. */
export function sectionAt(sections: ArrangementSection[], cycle: number): number {
	const at = songPosition(cycle, sections);
	return sections.findIndex((section) => at >= section.start && at < section.start + section.cycles);
}

/** The cycle to jump to for section `index`, in the same pass of the loop as `at`, so the bar counter does not jump back to 1. */
export function launchTarget(sections: ArrangementSection[], index: number, at: number): number | undefined {
	const section = sections[index];
	if (!section) return undefined;
	const length = songBars(sections);
	const pass = length > 0 ? Math.floor(Math.max(0, at) / length) : 0;
	return section.start + pass * length;
}

/** Pixels per bar of the timeline. */
export const MIN_ZOOM = 2;
export const MAX_ZOOM = 240;

export function clampZoom(zoom: number): number {
	return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number.isFinite(zoom) ? zoom : MIN_ZOOM));
}

/** The zoom that shows the whole song in `width` pixels. */
export function fitZoom(width: number, bars: number): number {
	return clampZoom(bars > 0 ? width / bars : MAX_ZOOM);
}

/** The scroll that keeps the bar under `anchor` (pixels from the left of the lanes) in place when the zoom changes. */
export function zoomAround(scroll: number, zoom: number, next: number, anchor: number): number {
	const bar = (scroll + anchor) / zoom;
	return Math.max(0, bar * next - anchor);
}

/** The scroll held inside the song: never before bar 0, never so far that the song's end leaves the left half empty. */
export function clampScroll(scroll: number, zoom: number, bars: number, width: number): number {
	const max = Math.max(0, bars * zoom - width / 2);
	return Math.min(max, Math.max(0, scroll));
}

/** Every how many bars the ruler writes a number, so numbers stay at least `minGap` pixels apart. */
export function rulerStep(zoom: number, minGap = 28): number {
	let step = 1;
	while (step * zoom < minGap) step *= 2;
	return step;
}

// ---- messages between the extension host and the Arrangement view ------------------------------------------------

/** The two faces of the view: the timeline, or the grid of parts by sections (Live's Session view). */
export type ArrangementMode = 'arrangement' | 'session';

/** One part of the song, as the view shows it in a lane header or a column title. */
export interface ArrangementTrack {
	/** The label as written: `$kick`, `_$snare`. */
	label: string;
	name: string;
	color?: string;
	muted: boolean;
	solo: boolean;
}

/** A launch of a section, as the engine reports it. */
export interface JumpState {
	state: 'queued' | 'landed' | 'dropped' | 'released';
	section: number;
	at: number;
	to: number;
}

export type ToArrangement =
	/**
	 * The song in front. `lanes[i]` belongs to `tracks[i]`. `sampled` is false while no engine has played this version
	 * of the song: the lanes are empty then. `stale`: the code does not parse, the tracks are the last good ones.
	 */
	| { type: 'model'; song?: string; tracks: ArrangementTrack[]; sections: ArrangementSection[]; lanes: Lane[]; sampled: boolean; ms?: number; stale?: boolean; automation?: AutomationView; endless?: boolean }
	/** The song's automation lanes changed (a take, an edit, an override, the file changed on disk). */
	| { type: 'automation'; automation: AutomationView }
	/** `lands`: the cycle a change that waits for the song's launch quantization lands on (src/shared/quantize.ts). */
	| { type: 'clock'; cycle: number; cps: number; at: number; lands?: number }
	| { type: 'playing'; on: boolean }
	| ({ type: 'jump' } & JumpState)
	/** The parts launched by hand from the Session grid, and from when; `rows`: the cells they were launched from. */
	| { type: 'clipLaunches'; launches: ClipLaunchView[]; rows?: [column: number, row: number][] }
	/** The scene that stays, none after Back to Arrangement or a stop. */
	| { type: 'held'; section?: number }
	/** The loop brace, also of another page of the same song. */
	| { type: 'loop'; loop?: LoopBrace }
	/** The frames of the connected control surfaces around the cells their pads hold, and how the cells are launched. */
	| { type: 'rings'; rings: RingView[]; launch: LaunchSettings }
	/** The answer to `clipMidi` `drag`: the clip at these bars as a .mid file, base64. */
	| { type: 'clipFile'; chain: number; start: number; bars: number; name: string; data: string }
	/** Takes of a microphone: the length and the input chosen, and the one that runs. */
	| { type: 'take'; take: TakeView }
	/** A line for the user over the view. It takes no focus and goes away by itself. */
	| { type: 'notice'; text: string }
	/** Asks the page for a `state` report. For the integration test. */
	| { type: 'report' }
	/** Scroll the timeline so this bar is at its left (a section picked from the list). */
	| { type: 'showBar'; bar: number };

/** The loop brace: bars that play again and again while it is `on`. It keeps its place while it is off. */
export interface LoopBrace {
	start: number;
	bars: number;
	on: boolean;
}

export type FromArrangement =
	| { type: 'ready' }
	/** A key for the whole song. The page answers it, it does not reach the host's Arrangement. */
	| { type: 'songKey'; key: SongKey }
	/** A click on the ruler or on a section: play from `cycle`, at once. */
	| { type: 'seek'; cycle: number }
	/** Space with a cursor in the Arrangement: the song starts at `cycle`. */
	| { type: 'play'; cycle: number }
	| { type: 'loop'; loop?: LoopBrace }
	/** A scene launch: jump to the section at the next bar line and stay in it. */
	| { type: 'launch'; section: number }
	/** Back to Arrangement: the song plays on, with no scene that stays and no part launched by hand. */
	| { type: 'release' }
	/**
	 * One cell of the Session grid: part `chain` loops `section` from the next bar line, or stops there (no section). A
	 * part in clip form launches its clip `clip` instead. `row`: the cell's row, where a clip of several scenes lights.
	 */
	| { type: 'launchClip'; chain: number; section?: number; clip?: string; row?: number }
	/** A gesture on the clips of part `chain` in the Arrangement or the Session: written as one edit. `part`: the label the page shows there, refused when the code has another part there now. `scenes`: the song keeps its scenes, also when the edit moves the bars they were read from. */
	| { type: 'clipEdit'; chain: number; part?: string; gesture: ClipGesture; scenes?: boolean }
	/** Gestures on several cells of the Session, written as one edit. `keep`: what they copy stays for a later paste. */
	| { type: 'clipBlock'; gestures: BlockGesture[]; keep?: boolean }
	/**
	 * The part of a column of the Session: `move`, `paste` and `duplicate` put it in front of column `before`. `part`: as of
	 * `clipEdit`; a paste names no part. `name`: of `rename`. `new` puts an empty part of kind `kind` behind the others.
	 */
	| { type: 'partEdit'; op: 'move' | 'cut' | 'copy' | 'paste' | 'duplicate' | 'delete' | 'rename' | 'new'; column: number; before?: number; part?: string; name?: string; kind?: PartKind }
	/** Whole scenes of the song: again, taken out, or longer and shorter; without `bars` the host asks how long. */
	| { type: 'sceneEdit'; op: 'duplicate' | 'delete' | 'length' | 'insert' | 'move' | 'rename'; first: number; last: number; bars?: number; /** `move`: the bar the scenes go in front of. */ at?: number; /** `rename`. */ label?: string }
	/** A time command: bars of all parts again, elsewhere, or taken out, or silent bars put in (without `bars` the host asks how many). */
	| { type: 'timeEdit'; op: 'repeat' | 'move' | 'remove' | 'silence'; from: number; to: number; at?: number; bars?: number }
	/** How long clip `key` of a part plays from bar `start`: the host asks, 1 to `max` bars. */
	| { type: 'clipLength'; chain: number; part?: string; start: number; bars: number; max: number; scenes?: boolean }
	/** Audio files dropped on a part (`chain`) or beside the parts. `scenes`: as of `clipEdit`. */
	| ({ type: 'dropSamples'; samples: SampleFile[]; scenes?: boolean; /** The clip whose sound the file becomes. */ clip?: string } & SamplePlace)
	/** A take of a microphone into a cell of an audio part, and what it is recorded with. */
	| { type: 'take'; ask: TakeAsk }
	/**
	 * The clip's MIDI menu: the clip at these bars on the system clipboard as a .mid file, or written where the user
	 * says; a .mid file from there put in at bar `start`. `drag`: the file's bytes, for a drag out of the page.
	 */
	| { type: 'clipMidi'; op: 'copy' | 'export' | 'drag'; chain: number; start: number; bars: number }
	| { type: 'clipMidi'; op: 'paste' | 'import'; chain: number; start: number }
	/** Rename... in the clip's window: the host asks for its new name. */
	| { type: 'clipRename'; chain: number; key: string }
	/** M or S of a track: the host flips `_` or `S` in its label, as the Faders view does. */
	| { type: 'toggle'; chain: number; button: 'mute' | 'solo' }
	/**
	 * A double click on a clip: open the part's clip editor from bar `bar`, on clip `clip` of a part in clip form. A
	 * generated part's clip (`generated`) has no editor: it goes to the part's code.
	 */
	| { type: 'openClip'; chain: number; bar: number; clip?: string; generated?: boolean }
	/** The title of a part in the Session: the Devices view shows that part. */
	/** The devices of a part, brought to the front; with `quiet` only when their view is open. */
	| { type: 'devices'; chain: number; quiet?: boolean }
	/** A sound for a new part: the Browser. */
	| { type: 'addPart' }
	/** A lane after an edit of its breakpoints (sent on mouse-up). No points: the lane is taken out. */
	| { type: 'automationPoints'; key: string; points: Point[] }
	/** The LED of a lane. */
	| { type: 'automationOn'; key: string; on: boolean }
	/** What the page shows, after it has drawn. For the integration test. */
	| {
			type: 'state';
			mode: ArrangementMode;
			sections: string[];
			lanes: number;
			clips: number;
			/** Filled cells of the Session grid. */
			cells: number;
			/** Where the playhead is drawn, in bars from the start of the song; undefined while stopped. */
			playhead?: number;
			/** The scene that plays now, -1 when none. */
			playingScene: number;
			/** The scene that waits for its bar, if any. */
			queued?: number;
			/** Automation lanes drawn, their points, and whether a hand move turned a lane off (Re-enable in Music Controls is lit). */
			automationLanes: number;
			automationPoints: number;
			reenable: boolean;
			width: number;
			height: number;
	  }
	| { type: 'log'; message: string };

/** Text color on a track color fill: dark on a light color, white on a dark one (relative luminance, WCAG). */
export function textOn(hex: string | undefined): '#111' | '#fff' {
	const rgb = channels(hex);
	return rgb && luminance(rgb) > 0.3 ? '#111' : '#fff';
}

/** The same on `share` of the color over a dark or a light panel: whichever of the two reads better there. */
export function textOnTint(hex: string, share: number, light: boolean): '#111' | '#fff' {
	const panel = light ? 243 : 37;
	const mixed = luminance((channels(hex) ?? [128, 128, 128]).map((one) => one * share + panel * (1 - share)));
	const [dark, white] = [(mixed + 0.05) / (luminance([17, 17, 17]) + 0.05), 1.05 / (mixed + 0.05)];
	return dark > white ? '#111' : '#fff';
}

function channels(hex: string | undefined): number[] | undefined {
	const digits = /^#([0-9a-f]{6})$/i.exec(hex ?? '')?.[1];
	return digits ? [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) : undefined;
}

function luminance(rgb: number[]): number {
	const [r = 0, g = 0, b = 0] = rgb.map((one) => (one / 255 <= 0.03928 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * A part's label without its mute and solo marks (`_$kick`, `$kick_`, `S$kick` are all `$kick`), so a lane keeps its
 * clips after an M or S click until the engine has sampled the new code. An `S` is a solo mark only before a `$`:
 * `Snare` is a name.
 */
export function laneKey(label: string): string {
	return label.replace(/^_+/, '').replace(/_+$/, '').replace(/^S(?=\$)/, '').replace(/^_+/, '');
}
