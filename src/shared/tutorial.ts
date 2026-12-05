// The tutorial game (#6d): the check language, the scoring and the shape of the progress kept in globalState. Pure, so
// the unit tests run every level against upstream Strudel in Node, and the host runs the same code against what the
// real engine evaluated. The levels are in levels.ts. See "Tutorial game" in doc/ARCHITECTURE.md.
import { noteNameToMidi, pitchOf } from './arrangement.ts';
import type { RenderHap } from './midiRender.ts';
import { must } from './must.ts';

/**
 * One requirement of a stage. Code checks read the text; pattern checks read the haps the engine gives for the first
 * cycles; `evaluates` is the runtime check. `label` is the line of the HUD's checklist, `tip` ends a failure message.
 */
export type TutorialCheck = { label: string; tip?: string } & (
	| { kind: 'evaluates' }
	/** A call of `name(` or `.name(` outside comments, at least `min` times (1). */
	| { kind: 'calls'; name: string; min?: number }
	/** A mini-notation feature inside a string of the code. */
	| { kind: 'mini'; feature: MiniFeature }
	/** Some hap plays sound `sound` (the `s` of its value, without the sample number). */
	| { kind: 'sound'; sound: string }
	/** Onsets per cycle (of `sound`, or of everything), in every cycle of `cycles` (all checked cycles by default). */
	| { kind: 'onsets'; sound?: string; count: number; cycles?: number[] }
	/** At least `min` different pitches; with `pitchClasses`, all of them in that set (0 = C); with `below`, all lower. */
	| { kind: 'notes'; min: number; pitchClasses?: number[]; below?: number; sound?: string }
	/** At least `min` different pitches start at the same time somewhere. */
	| { kind: 'chord'; min: number }
	/** An effect value on some hap (of `sound`): `lpf` and its aliases are `cutoff`. In [min, max] when given. */
	| { kind: 'effect'; name: string; min?: number; max?: number; sound?: string }
	/** Some hap carries `.bank(...)`, this one when `bank` is given (case does not matter). */
	| { kind: 'bank'; bank?: string }
	/** At least `min` labelled parts that make a sound. */
	| { kind: 'parts'; min: number }
	/** Not every cycle is the same: `< >` or `arrange` changes something from cycle to cycle. */
	| { kind: 'varies'; sound?: string }
	/** The tempo in BPM (four beats per cycle), within half a beat. */
	| { kind: 'tempo'; bpm: number }
);

export type MiniFeature = 'multiply' | 'rest' | 'group' | 'alternate' | 'euclid' | 'chord';

export interface TutorialStage {
	/** `<chapter>-<stage>`, also the file name: `tutorial/1-2.strudel`. */
	id: string;
	chapter: number;
	/** 1-based inside the chapter. */
	index: number;
	title: string;
	brief: string;
	/** The file a stage starts from, with `// TODO:` comments where to write. */
	starterCode: string;
	/** Tiered: the first is a nudge, the last nearly gives the answer. */
	hints: string[];
	checks: TutorialCheck[];
	/** A code that passes. The unit tests run it. */
	solution: string;
	/** Hardcore mode's time, in seconds. */
	parSeconds: number;
	/** How many cycles the pattern checks read (4 when not given). */
	cycles?: number;
}

export interface TutorialChapter {
	chapter: number;
	title: string;
	stages: TutorialStage[];
}

/** What the engine gave for a code: the haps of each part in [0, cycles), the tempo, or the error. */
export interface SongProbe {
	code: string;
	cycles: number;
	cps?: number;
	parts: { chain: string; haps: RenderHap[] }[];
	error?: string;
	/** Where the error is, as an offset of `code`, when the engine knows it. */
	errorFrom?: number;
}

export interface CheckResult {
	label: string;
	ok: boolean;
	/** What is wrong, concretely, when not ok. */
	message?: string;
	/** 0-based line of the code the failure is about, when the check knows it. */
	line?: number;
}

export interface VerifyResult {
	passed: boolean;
	results: CheckResult[];
	/** The first failure, which the HUD says in full. */
	failed?: CheckResult;
}

// ---- The code ----

/** The code with comments blanked out (same length, so offsets and lines stay). Strings are kept. */
export function stripComments(code: string): string {
	let out = '';
	let i = 0;
	while (i < code.length) {
		const c = code[i];
		if (c === '"' || c === "'" || c === '`') {
			const end = stringEnd(code, i);
			out += code.slice(i, end);
			i = end;
		} else if (c === '/' && code[i + 1] === '/') {
			const end = code.indexOf('\n', i);
			const stop = end < 0 ? code.length : end;
			out += ' '.repeat(stop - i);
			i = stop;
		} else if (c === '/' && code[i + 1] === '*') {
			const end = code.indexOf('*/', i + 2);
			const stop = end < 0 ? code.length : end + 2;
			out += code.slice(i, stop).replace(/[^\n]/g, ' ');
			i = stop;
		} else {
			out += c;
			i++;
		}
	}
	return out;
}

function stringEnd(code: string, from: number): number {
	const quote = code[from];
	let i = from + 1;
	while (i < code.length && code[i] !== quote) {
		if (code[i] === '\\') i++;
		else if (code[i] === '\n' && quote !== '`') break;
		i++;
	}
	return Math.min(code.length, i + 1);
}

/** The strings of the code outside comments: mini-notation lives in them. With where each starts. */
export function codeStrings(code: string): { text: string; from: number }[] {
	const clean = stripComments(code);
	const found: { text: string; from: number }[] = [];
	for (let i = 0; i < clean.length; i++) {
		const c = clean[i];
		if (c !== '"' && c !== "'" && c !== '`') continue;
		const end = stringEnd(clean, i);
		found.push({ text: clean.slice(i + 1, end - 1), from: i });
		i = end - 1;
	}
	return found;
}

const MINI_TESTS: Record<MiniFeature, RegExp> = {
	multiply: /\*\s*\d/,
	rest: /(^|[\s[<{,])[~-](?=$|[\s\]>},])/,
	group: /\[[^\]]*\s[^\]]*\]/,
	alternate: /</,
	euclid: /\(\s*\d+\s*,\s*\d+/,
	chord: /\[[^\]]*,[^\]]*\]/,
};

/** What a feature is called in a message, and an example of it. */
const MINI_NAMES: Record<MiniFeature, [string, string]> = {
	multiply: ['a star', 'bd*4'],
	rest: ['a rest ~', 'bd ~ sd ~'],
	group: ['a group [ ] of two or more sounds', 'bd [hh hh]'],
	alternate: ['< > (one each cycle)', 'bd <sd cp>'],
	euclid: ['a Euclidean rhythm', 'rim(3,8)'],
	chord: ['notes played together', '[c3,e3,g3]'],
};

/** 0-based line of an offset. */
export function lineOf(code: string, offset: number): number {
	return code.slice(0, Math.max(0, offset)).split('\n').length - 1;
}

/** The line of the first `// TODO` comment: where the stage asks to write, for a failure without a place. */
export function todoLine(code: string): number | undefined {
	const at = code.search(/\/\/\s*TODO/);
	return at < 0 ? undefined : lineOf(code, at);
}

/** The line where `needle` first appears outside comments, else the TODO line. */
function lineFor(code: string, needle: string | undefined): number | undefined {
	if (needle) {
		const at = stripComments(code).indexOf(needle);
		if (at >= 0) return lineOf(code, at);
	}
	return todoLine(code);
}

function callCount(code: string, name: string): number {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	return [...stripComments(code).matchAll(new RegExp(`(^|[^\\w$])${escaped}\\s*\\(`, 'g'))].length;
}

// ---- The pattern ----

interface Hit {
	begin: number;
	sound?: string;
	pitch?: number;
	value: Record<string, unknown>;
	chain: string;
}

/** Effects by the names people write, to the control upstream keeps in the value (@strudel/core 1.2.6 controls.mjs). */
const EFFECT_ALIASES: Record<string, string> = { lpf: 'cutoff', lp: 'cutoff', ctf: 'cutoff', hpf: 'hcutoff', hp: 'hcutoff', sz: 'size', delayfb: 'delayfeedback' };

/** Every onset of the parts that sound; a muted part (`_$kick`) is left out. */
function hitsOf(probe: SongProbe): Hit[] {
	const hits: Hit[] = [];
	for (const part of probe.parts) {
		if (part.chain.startsWith('_')) continue;
		for (const hap of part.haps) {
			const value: Record<string, unknown> = typeof hap.value === 'object' && hap.value ? hap.value : typeof hap.value === 'string' && noteNameToMidi(hap.value) === undefined ? { s: hap.value } : { note: hap.value };
			const sound = typeof value.s === 'string' ? value.s.split(':')[0] : undefined;
			const pitch = pitchOf(value);
			hits.push({ begin: hap.begin, sound, pitch: pitch === undefined ? undefined : Math.round(pitch), value, chain: part.chain });
		}
	}
	return hits;
}

function count(n: number, word: string): string {
	return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** What a sound is called in a message: `I hear 2 kicks`, not `2 bds`. */
const SOUND_WORDS: Record<string, string> = { bd: 'kick', sd: 'snare', hh: 'hat', oh: 'open hat', cp: 'clap', rim: 'rim', lt: 'tom', mt: 'tom', ht: 'tom', cr: 'crash', rd: 'ride' };

function sounds(n: number, sound: string | undefined): string {
	if (!sound) return count(n, 'sound');
	const word = SOUND_WORDS[sound];
	return word ? `${count(n, word)} (${sound})` : `${n} x ${sound}`;
}

const NOTE_NAMES = ['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b'];

/** A MIDI number as Strudel names it: 48 is c3. */
export function noteName(midi: number): string {
	return `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

/** One check against the code and the probe. */
export function runCheck(check: TutorialCheck, probe: SongProbe): CheckResult {
	const { code } = probe;
	const tip = check.tip ? ` ${check.tip}` : '';
	const fail = (message: string, line?: number): CheckResult => ({ label: check.label, ok: false, message: message + tip, line });
	const ok: CheckResult = { label: check.label, ok: true };
	if (check.kind === 'evaluates') {
		if (!probe.error) return ok;
		return fail(`The code stops with an error: ${probe.error}`, probe.errorFrom !== undefined ? lineOf(code, probe.errorFrom) : undefined);
	}
	if (check.kind === 'calls') {
		const n = callCount(code, check.name);
		const min = check.min ?? 1;
		return n >= min ? ok : fail(n ? `I see ${check.name}() ${n} times, the stage wants ${min}.` : `I do not see ${check.name}() in the code yet.`, todoLine(code));
	}
	if (check.kind === 'mini') {
		const strings = codeStrings(code);
		const [what, example] = MINI_NAMES[check.feature];
		return strings.some((s) => MINI_TESTS[check.feature].test(s.text)) ? ok : fail(`No string in the code has ${what} yet, as in ${example}.`, todoLine(code));
	}
	// Pattern checks need a code that runs. The runtime check says why; these say they could not listen.
	if (probe.error) return fail('I cannot hear anything: the code does not run.', probe.errorFrom !== undefined ? lineOf(code, probe.errorFrom) : todoLine(code));
	const cycles = Math.max(1, probe.cycles);
	const all = hitsOf(probe);
	const of = (sound?: string) => (sound ? all.filter((h) => h.sound === sound) : all);
	const listening: Listening = { code, cycles, all, of, ok, fail };
	switch (check.kind) {
		case 'sound':
			return of(check.sound).length ? ok : fail(`I do not hear ${check.sound} yet.`, lineFor(code, check.sound));
		case 'onsets':
			return onsetsCheck(check, listening);
		case 'notes':
			return notesCheck(check, listening);
		case 'chord':
			return chordCheck(check, listening);
		case 'effect':
			return effectCheck(check, listening);
		case 'bank': {
			const banks = [...new Set(all.flatMap((h) => (typeof h.value.bank === 'string' ? [h.value.bank] : [])))];
			if (!banks.length) return fail('No sound plays from a drum machine bank yet.', todoLine(code));
			if (check.bank && !banks.some((b) => b.toLowerCase() === check.bank!.toLowerCase())) return fail(`I hear the bank ${banks[0]}, the stage wants ${check.bank}.`, lineFor(code, '.bank('));
			return ok;
		}
		case 'parts': {
			const parts = new Set(all.filter((h) => h.chain !== '' && !h.chain.startsWith('$#')).map((h) => h.chain));
			return parts.size >= check.min ? ok : fail(`I hear ${count(parts.size, 'named part')}, the stage wants ${check.min}.`, todoLine(code));
		}
		case 'varies':
			return variesCheck(check, listening);
		case 'tempo': {
			const bpm = (probe.cps ?? 0.5) * 240;
			return Math.abs(bpm - check.bpm) <= 0.5 ? ok : fail(`The song runs at ${Math.round(bpm * 10) / 10} BPM, the stage wants ${check.bpm}.`, lineFor(code, 'setcpm(') ?? lineFor(code, 'setcps('));
		}
	}
}

/** What a check of the pattern reads: the code, the cycles listened to and the hits heard, and its two answers. */
interface Listening {
	code: string;
	cycles: number;
	all: Hit[];
	of(sound?: string): Hit[];
	ok: CheckResult;
	fail(message: string, line?: number): CheckResult;
}

/** How many times a sound starts in each cycle. */
function onsetsCheck(check: Extract<TutorialCheck, { kind: 'onsets' }>, c: Listening): CheckResult {
	const { code, cycles, of, ok, fail } = c;
	const wanted = check.cycles ?? [...Array(cycles).keys()];
	const hits = of(check.sound);
	const counts = wanted.map((cycle) => hits.filter((h) => h.begin >= cycle - 1e-9 && h.begin < cycle + 1 - 1e-9).length);
	const wrong = counts.findIndex((n) => n !== check.count);
	if (wrong < 0) return ok;
	// "Per cycle" only when every cycle says the same; else the first cycle that is off.
	const where = wanted.length === cycles && counts.every((n) => n === counts[0]) ? ' per cycle' : ` in cycle ${must(wanted[wrong], 'the wrong cycle') + 1}`;
	return fail(`I hear ${sounds(must(counts[wrong], 'the wrong count'), check.sound)}${where}, the stage wants ${check.count}.`, lineFor(code, check.sound));
}

/** Enough different notes, in the scale and below a pitch when the stage says so. */
function notesCheck(check: Extract<TutorialCheck, { kind: 'notes' }>, c: Listening): CheckResult {
	const { code, of, ok, fail } = c;
	const pitches = [...new Set(of(check.sound).flatMap((h) => (h.pitch === undefined ? [] : [h.pitch])))];
	if (pitches.length < check.min) return fail(pitches.length ? `I hear ${count(pitches.length, 'different note')}, the stage wants ${check.min}.` : 'I hear no notes yet.', lineFor(code, 'note(') ?? lineFor(code, 'n('));
	if (check.pitchClasses) {
		const outside = pitches.filter((p) => !check.pitchClasses!.includes(((p % 12) + 12) % 12));
		if (outside.length) return fail(`${outside.map(noteName).join(', ')} ${outside.length === 1 ? 'is' : 'are'} outside the scale.`, todoLine(code));
	}
	if (check.below !== undefined) {
		const high = pitches.filter((p) => p >= check.below!);
		if (high.length) return fail(`${count(high.length, 'note')} ${high.length === 1 ? 'is' : 'are'} too high: the highest is ${noteName(Math.max(...high))}, the stage wants all below ${noteName(check.below!)}.`, lineFor(code, 'note('));
	}
	return ok;
}

/** The fullest chord: the most notes that start together. */
function chordCheck(check: Extract<TutorialCheck, { kind: 'chord' }>, c: Listening): CheckResult {
	const { code, all, ok, fail } = c;
	const at = new Map<number, Set<number>>();
	for (const hit of all) {
		if (hit.pitch === undefined) continue;
		const key = Math.round(hit.begin * 1e6);
		(at.get(key) ?? at.set(key, new Set()).get(key)!).add(hit.pitch);
	}
	const most = Math.max(0, ...[...at.values()].map((s) => s.size));
	return most >= check.min ? ok : fail(most > 1 ? `The fullest chord I hear has ${most} notes, the stage wants ${check.min}.` : 'I hear single notes, no chord yet.', lineFor(code, 'note('));
}

/** An effect on a sound, in the range the stage wants. */
function effectCheck(check: Extract<TutorialCheck, { kind: 'effect' }>, c: Listening): CheckResult {
	const { code, of, ok, fail } = c;
	const key = EFFECT_ALIASES[check.name] ?? check.name;
	const values = of(check.sound).flatMap((h) => (typeof h.value[key] === 'number' ? [h.value[key] as number] : []));
	if (!values.length) return fail(`I hear no .${check.name}() ${check.sound ? `on ${check.sound} ` : ''}yet.`, lineFor(code, check.sound) ?? todoLine(code));
	const inRange = values.some((v) => (check.min === undefined || v >= check.min) && (check.max === undefined || v <= check.max));
	if (inRange) return ok;
	const range = check.min !== undefined && check.max !== undefined ? `between ${check.min} and ${check.max}` : check.min !== undefined ? `at least ${check.min}` : `at most ${check.max}`;
	return fail(`.${check.name}() is ${values[0]}, the stage wants ${range}.`, lineFor(code, `.${check.name}(`));
}

/** Not every cycle the same. */
function variesCheck(check: Extract<TutorialCheck, { kind: 'varies' }>, c: Listening): CheckResult {
	const { code, cycles, of, ok, fail } = c;
	const shapes = new Set<string>();
	const hits = of(check.sound);
	for (let cycle = 0; cycle < cycles; cycle++) {
		shapes.add(
			hits
				.filter((h) => h.begin >= cycle - 1e-9 && h.begin < cycle + 1 - 1e-9)
				.map((h) => `${Math.round((h.begin - cycle) * 1e4)}:${h.sound ?? ''}:${h.pitch ?? ''}`)
				.sort()
				.join(' '),
		);
	}
	return shapes.size > 1 ? ok : fail(`Every cycle sounds the same over ${cycles} cycles.`, todoLine(code));
}

/** Every check of a stage; the first failure is the one the HUD says. */
export function runChecks(stage: Pick<TutorialStage, 'checks'>, probe: SongProbe): VerifyResult {
	const results = stage.checks.map((check) => runCheck(check, probe));
	const failed = results.find((r) => !r.ok);
	return { passed: !failed, results, ...(failed ? { failed } : {}) };
}

// ---- Scoring and progress ----

export const BASE_POINTS = 100;
export const FIRST_TRY_BONUS = 50;
export const NO_HINT_BONUS = 50;
export const HINT_PENALTY = 25;
/** A pass never scores less, so a stage solved with every hint still moves the score. */
export const MIN_POINTS = 10;

/** The combo multiplier for a streak of passes before this one: x1, x2 from two, x3 from four, x4 from six. */
export function multiplier(streak: number): number {
	return Math.min(4, 1 + Math.floor(Math.max(0, streak) / 2));
}

export interface Attempt {
	stage: string;
	startedAt: number;
	/** Verifies that failed in this attempt. */
	fails: number;
	hints: number;
	passed: boolean;
	/** Hardcore: when the time runs out (ms epoch); undefined when off. */
	deadline?: number;
	parSeconds?: number;
	/** The time ran out in this attempt: Retry starts a fresh one. */
	timedOut?: boolean;
}

export interface PassScore {
	points: number;
	stars: number;
	multiplier: number;
	firstTry: boolean;
	noHint: boolean;
	/** Hardcore only: points for the time left. */
	speedBonus: number;
	seconds: number;
}

/** What a pass is worth: base, first-try and no-hint bonuses, minus the hints, plus Hardcore's speed, times the combo. */
export function scorePass(attempt: Attempt, streak: number, now: number): PassScore {
	const firstTry = attempt.fails === 0;
	const noHint = attempt.hints === 0;
	const seconds = Math.max(0, (now - attempt.startedAt) / 1000);
	const speedBonus = attempt.deadline !== undefined && attempt.parSeconds ? Math.round((BASE_POINTS * Math.max(0, attempt.deadline - now)) / (attempt.parSeconds * 1000)) : 0;
	const raw = BASE_POINTS + (firstTry ? FIRST_TRY_BONUS : 0) + (noHint ? NO_HINT_BONUS : 0) - attempt.hints * HINT_PENALTY + speedBonus;
	const combo = multiplier(streak);
	return { points: Math.max(MIN_POINTS, raw) * combo, stars: 1 + (firstTry ? 1 : 0) + (noHint ? 1 : 0), multiplier: combo, firstTry, noHint, speedBonus, seconds };
}

export interface StageProgress {
	/** Best stars, 1 to 3. */
	stars: number;
	/** Best points of one pass. */
	best: number;
	/** Fastest pass, in seconds. */
	bestSeconds?: number;
	/** Passed in Hardcore mode at least once. */
	hardcore?: boolean;
	passes: number;
}

/** What `context.globalState` keeps under `strdltn.tutorial`. */
export interface TutorialProgress {
	version: 1;
	score: number;
	/** Stages passed in a row; a Hardcore timeout or a Retry before the pass breaks it. */
	streak: number;
	bestStreak: number;
	/** Stages passed in a row in Hardcore mode; a timeout breaks it. */
	hardcoreStreak: number;
	hardcore: boolean;
	sfx: boolean;
	stages: Record<string, StageProgress>;
}

export const PROGRESS_KEY = 'strdltn.tutorial';

export function emptyProgress(): TutorialProgress {
	return { version: 1, score: 0, streak: 0, bestStreak: 0, hardcoreStreak: 0, hardcore: false, sfx: true, stages: {} };
}

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);

/** The stored progress, made whole: a missing or broken value gives a fresh start, unknown fields are dropped. */
export function readProgress(raw: unknown): TutorialProgress {
	const fresh = emptyProgress();
	if (!raw || typeof raw !== 'object') return fresh;
	const data = raw as Partial<Record<keyof TutorialProgress, unknown>>;
	const stages: Record<string, StageProgress> = {};
	if (data.stages && typeof data.stages === 'object') {
		for (const [id, value] of Object.entries(data.stages as Record<string, unknown>)) {
			if (!value || typeof value !== 'object') continue;
			const s = value as Record<string, unknown>;
			stages[id] = {
				stars: Math.min(3, Math.max(1, Math.round(num(s.stars, 1)))),
				best: num(s.best),
				...(typeof s.bestSeconds === 'number' ? { bestSeconds: num(s.bestSeconds) } : {}),
				...(s.hardcore === true ? { hardcore: true } : {}),
				passes: Math.round(num(s.passes, 1)),
			};
		}
	}
	return {
		version: 1,
		score: num(data.score),
		streak: Math.round(num(data.streak)),
		bestStreak: Math.round(num(data.bestStreak)),
		hardcoreStreak: Math.round(num(data.hardcoreStreak)),
		hardcore: data.hardcore === true,
		sfx: data.sfx !== false,
		stages,
	};
}

/** The progress after a pass: score, streaks, and the stage's best stars, points and time. */
export function applyPass(progress: TutorialProgress, stage: string, score: PassScore, hardcore: boolean): TutorialProgress {
	const before = progress.stages[stage];
	const streak = progress.streak + 1;
	return {
		...progress,
		score: progress.score + score.points,
		streak,
		bestStreak: Math.max(progress.bestStreak, streak),
		hardcoreStreak: hardcore ? progress.hardcoreStreak + 1 : progress.hardcoreStreak,
		stages: {
			...progress.stages,
			[stage]: {
				stars: Math.max(before?.stars ?? 0, score.stars),
				best: Math.max(before?.best ?? 0, score.points),
				bestSeconds: Math.min(before?.bestSeconds ?? Infinity, Math.round(score.seconds * 10) / 10),
				...(hardcore || before?.hardcore ? { hardcore: true } : {}),
				passes: (before?.passes ?? 0) + 1,
			},
		},
	};
}

/** The progress after the Hardcore time ran out, or a Retry before the pass: the streaks break. */
export function breakStreak(progress: TutorialProgress, hardcore: boolean): TutorialProgress {
	return { ...progress, streak: 0, hardcoreStreak: hardcore ? 0 : progress.hardcoreStreak };
}

export const RANKS: { name: string; score: number }[] = [
	{ name: 'Listener', score: 0 },
	{ name: 'Beat maker', score: 500 },
	{ name: 'Groover', score: 1500 },
	{ name: 'Producer', score: 3000 },
	{ name: 'Live coder', score: 6000 },
];

export function rankOf(score: number): string {
	return [...RANKS].reverse().find((r) => score >= r.score)!.name;
}

/** Stars as text for a row of the Browser: `***`, `**-`, or nothing before the first pass. */
export function starText(stars: number | undefined): string {
	if (!stars) return '';
	return '*'.repeat(stars) + '-'.repeat(3 - stars);
}

/** A tutorial file's stage id, from its path: `.../tutorial/1-2.strudel` is `1-2`. */
export function stageIdOfPath(path: string): string | undefined {
	return /(?:^|[\\/])tutorial[\\/](\d+-\d+)\.strudel$/i.exec(path)?.[1];
}

// ---- Messages ----

/** What the HUD of a tutorial file shows. Sent whole on every change. */
export interface TutorialHud {
	stage: { id: string; chapter: number; chapterTitle: string; index: number; count: number; title: string; brief: string; checks: string[] };
	score: number;
	streak: number;
	bestStreak: number;
	multiplier: number;
	rank: string;
	/** This stage's best stars so far. */
	stars: number;
	hints: string[];
	hintsLeft: number;
	hardcore: { on: boolean; parSeconds: number; endsAt?: number; timedOut?: boolean };
	sfx: boolean;
	passed: boolean;
	/** The last Verify of this attempt. */
	result?: VerifyResult & { points?: number; firstTry?: boolean; noHint?: boolean };
	next?: { id: string; title: string };
	/** Counts up with each event, so the page plays a sound once per event, not per redraw. */
	seq: number;
	event?: 'start' | 'pass' | 'fail' | 'timeout' | 'hint' | 'streak';
	/** The host's clock when the message was made: the page corrects its countdown by it. */
	now: number;
	/** Where the user left the HUD and whether it is folded; kept in globalState, as a webview's own storage does not outlive its tab. */
	place: HudPlace;
}

export interface HudPlace {
	x?: number;
	y?: number;
	collapsed?: boolean;
}

export type TutorialAction = 'verify' | 'hint' | 'next' | 'retry' | 'hardcore' | 'sfx';
