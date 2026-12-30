// The guided tour: a walk through Strudel code and the views, one callout at a time. A step waits for the code to match
// (the game's code checks, or a pattern) or for a message a view sends anyway (a knob turned, a cell clicked). Pure:
// the steps are in tourSteps.ts, the host is src/extension/tour.ts, the bubble is src/ui/callout.ts. See "Guided tour"
// in doc/ARCHITECTURE.md.
import { runCheck, stripComments, type SongProbe, type TutorialCheck } from './tutorial.ts';

/** A page a callout can be drawn in: the Strudel editor of the tour's song, or a view by the name of its page. */
export type TourView = 'editor' | 'devices' | 'mixer' | 'browser';

/** Where a step points. */
export interface TourTarget {
	view: TourView;
	/** A CSS selector in that page: a `data-tour` name, or a hook the page has for its own tests (`data-card`). */
	selector?: string;
	/** Editor only: a pattern of the song; the arrow points at the start of the first line it matches. */
	line?: string;
	/** Where it is in words: for VS Code's own UI, which a page cannot point into, or when the page is not on screen. */
	where?: string;
}

/** A message a page sends, as a pattern: every key given must match, an array matches when some element does. */
export type TourPattern = { [key: string]: TourPatternValue };
type TourPatternValue = string | number | boolean | TourPattern | TourPattern[];

/** The code checks of the game that read the text only: they need no engine. */
export type TourCodeCheck = Extract<TutorialCheck, { kind: 'calls' | 'mini' }>;

export type TourUntil =
	/**
	 * Every pattern (a regular expression on the song, comments blanked unless `comments`) and every check of the game
	 * passes, and then, when the song is evaluated, it runs, something sounds and every check of `hears` passes.
	 */
	| { kind: 'code'; matches?: string[]; flags?: string; comments?: boolean; checks?: TourCodeCheck[]; hears?: TutorialCheck[] }
	/** A page of `view` sent a message that matches one of the patterns. */
	| { kind: 'message'; view: TourView; any: TourPattern[] };

/** Views a step opens before it shows, when they are not on screen. Song modes switch the song tab's viewport. */
export type TourOpen = 'devices' | 'mixer' | 'browser' | 'session';

export interface TourStep {
	id: string;
	target: TourTarget;
	/** What to do, one sentence. */
	say: string;
	/** What to watch, one sentence. */
	watch: string;
	until: TourUntil;
	open?: TourOpen;
	/** The part the Rack and the Faders show for this step (`$drums`): the cursor goes to it. */
	part?: string;
	/** What Skip writes on a code step, so the steps after it find the code they expect: a regular expression and its replacement. */
	fix?: { find: string; replace: string };
	/** What Solution writes on a code step: the whole expected line (`text`) in place of the lines `line` matches, else the fix. */
	solution?: { line: string; text: string };
}

export interface TourSection {
	id: string;
	title: string;
	/** The chapter of the game this section opens. */
	chapter?: number;
	steps: TourStep[];
}

/** What `context.globalState` keeps under `strdltn.tour`: view state, never song data. */
export interface TourProgress {
	version: 1;
	/** The step shown, as an index of every step in order. */
	step: number;
	/** Sections whose last step was passed, met or skipped. */
	sections: string[];
	/** Steps met by the user, not skipped. */
	met: string[];
	finished: boolean;
}

export const TOUR_KEY = 'strdltn.tour';

export function emptyTour(): TourProgress {
	return { version: 1, step: 0, sections: [], met: [], finished: false };
}

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);

/** The stored progress, made whole: a missing or broken value is a fresh start. */
export function readTour(raw: unknown, count: number): TourProgress {
	if (!raw || typeof raw !== 'object') return emptyTour();
	const data = raw as Record<string, unknown>;
	const step = typeof data.step === 'number' && Number.isInteger(data.step) ? Math.min(Math.max(0, data.step), Math.max(0, count - 1)) : 0;
	return { version: 1, step, sections: strings(data.sections), met: strings(data.met), finished: data.finished === true };
}

/** Every step in order, with its section. */
export function flatSteps(sections: readonly TourSection[]): { step: TourStep; section: TourSection; index: number }[] {
	return sections.flatMap((section) => section.steps.map((step, index) => ({ step, section, index })));
}

/** The progress after the step shown is passed: met by the user, or skipped. The last step of a section finishes it. */
export function passStep(progress: TourProgress, sections: readonly TourSection[], how: 'met' | 'skip'): TourProgress {
	const all = flatSteps(sections);
	const here = all[progress.step];
	if (!here) return progress;
	const last = here.index === here.section.steps.length - 1;
	const sectionsDone = last && !progress.sections.includes(here.section.id) ? [...progress.sections, here.section.id] : progress.sections;
	const met = how === 'met' && !progress.met.includes(here.step.id) ? [...progress.met, here.step.id] : progress.met;
	const finished = progress.step >= all.length - 1;
	return { ...progress, step: finished ? progress.step : progress.step + 1, sections: sectionsDone, met, finished: progress.finished || finished };
}

/** One step back; the first step stays. */
export function stepBack(progress: TourProgress): TourProgress {
	return { ...progress, step: Math.max(0, progress.step - 1) };
}

/** The game's chapters the finished sections open. */
export function unlockedChapters(progress: Pick<TourProgress, 'sections'>, sections: readonly TourSection[]): number[] {
	return sections.flatMap((s) => (s.chapter !== undefined && progress.sections.includes(s.id) ? [s.chapter] : []));
}

/** The section that opens a chapter, for the message on a locked stage. */
export function sectionOfChapter(chapter: number, sections: readonly TourSection[]): TourSection | undefined {
	return sections.find((s) => s.chapter === chapter);
}

/** Whether a code step's expectation holds for `code`. Message steps never hold on code. */
export function codeMet(until: TourUntil, code: string): boolean {
	if (until.kind !== 'code') return false;
	// A comment that holds the expected text is not code: only the color step asks for a comment.
	const text = until.comments ? code : stripComments(code);
	const patterns = (until.matches ?? []).every((source) => new RegExp(source, until.flags).test(text));
	const probe = { code, cycles: 1, parts: [] };
	return patterns && (until.checks ?? []).every((check) => runCheck(check, probe).ok);
}

/**
 * Whether a code step is met by the song as the engine evaluated it: the text holds what the step asks, the code runs,
 * a part that is not muted sounds, and every check of `hears` passes. `note` says what is missing.
 */
export function judgeCode(until: TourUntil, probe: SongProbe): { ok: boolean; note?: string } {
	if (until.kind !== 'code') return { ok: false };
	if (!codeMet(until, probe.code)) return { ok: false, note: 'Not yet: the code does not do what the step asks.' };
	if (probe.error) return { ok: false, note: `The code stops with an error: ${probe.error}` };
	if (!probe.parts.some((part) => !part.chain.startsWith('_') && part.haps.length)) return { ok: false, note: 'The code runs, but nothing sounds.' };
	const failed = (until.hears ?? []).map((check) => runCheck(check, probe)).find((result) => !result.ok);
	return failed ? { ok: false, note: failed.message ?? `Not yet: ${failed.label}.` } : { ok: true };
}

/** The code after Solution of a code step: the expected line written over the step's line, or the fix when there is none. */
export function solveCode(step: TourStep, code: string): string | undefined {
	const solution = step.solution;
	const line = solution && new RegExp(solution.line, 'm');
	if (!solution || !line?.test(code)) return fixCode(step, code);
	const solved = code.replace(line, () => solution.text);
	return solved === code ? undefined : solved;
}

/** Whether `message` matches `pattern`: every key of the pattern, deeply; an array in the pattern matches when some element of the message's array matches its first entry. */
export function matchesPattern(pattern: TourPatternValue, message: unknown): boolean {
	if (Array.isArray(pattern)) return Array.isArray(message) && message.some((item) => matchesPattern(pattern[0] ?? {}, item));
	if (pattern && typeof pattern === 'object') {
		if (!message || typeof message !== 'object') return false;
		const record = message as Record<string, unknown>;
		return Object.entries(pattern).every(([key, value]) => matchesPattern(value, record[key]));
	}
	return pattern === message;
}

/** Whether a message of a page of `view` meets the step. */
export function messageMet(until: TourUntil, view: TourView, message: unknown): boolean {
	return until.kind === 'message' && until.view === view && until.any.some((pattern) => matchesPattern(pattern, message));
}

/** The code after Skip of a code step: its fix applied, or undefined when there is none or it changes nothing. */
export function fixCode(step: TourStep, code: string): string | undefined {
	if (!step.fix || codeMet(step.until, code)) return undefined;
	const fixed = code.replace(new RegExp(step.fix.find), step.fix.replace);
	return fixed === code ? undefined : fixed;
}

/** Where the arrow points in the code: the start of the line of the first match, or undefined. */
export function lineOffset(code: string, pattern: string | undefined): number | undefined {
	if (!pattern) return undefined;
	const match = new RegExp(pattern, 'm').exec(code);
	if (!match) return undefined;
	return code.lastIndexOf('\n', match.index - 1) + 1;
}

/** What a page draws for the step shown. */
export interface TourCallout {
	step: string;
	/** 1-based, of all steps. */
	number: number;
	count: number;
	section: string;
	say: string;
	watch: string;
	/** Where the arrow points: a selector of the page, or an offset of the code in the Strudel editor. */
	selector?: string;
	offset?: number;
	where?: string;
	/** Drawn at the top of the page without an arrow: the target is in another view or in VS Code's own UI. */
	docked?: boolean;
	/** The bubble is docked in the song's tab: this page only rings the target, which the bubble would have covered. */
	ringOnly?: boolean;
	/** The step is met: the bubble says so, and the next step follows. */
	met?: boolean;
	canBack: boolean;
	/** A code step: Play (or Ctrl+Enter) checks it. */
	code?: boolean;
	/** The line Solution writes, on a code step that has one. */
	solution?: string;
	/** Why the last check did not pass. */
	note?: string;
}

export type ToTourPage = { type: 'tourCallout'; callout: TourCallout | null };

/** The bubble's buttons: Skip, Back, close (`stop`), Play and Stop of the song (`play`, `halt`), Solution. */
export type TourButton = 'skip' | 'back' | 'stop' | 'play' | 'halt' | 'solution';
const BUTTONS: readonly string[] = ['skip', 'back', 'stop', 'play', 'halt', 'solution'] satisfies TourButton[];

export type FromTourPage =
	| { type: 'tourAction'; action: TourButton }
	/** What the page drew: whether it found the target, and whether the bubble is docked. */
	| { type: 'tourShown'; step: string; found: boolean; docked: boolean };

/** A message from a page as a tour message, or undefined. Page messages are `unknown` until checked. */
export function readTourMessage(message: unknown): FromTourPage | undefined {
	if (!message || typeof message !== 'object') return undefined;
	const m = message as Record<string, unknown>;
	if (m.type === 'tourAction' && typeof m.action === 'string' && BUTTONS.includes(m.action)) return { type: 'tourAction', action: m.action as TourButton };
	if (m.type === 'tourShown' && typeof m.step === 'string') return { type: 'tourShown', step: m.step, found: m.found === true, docked: m.docked === true };
	return undefined;
}
