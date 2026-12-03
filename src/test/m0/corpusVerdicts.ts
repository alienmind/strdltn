// The verdicts of the corpus run (src/test/m0/corpus.ts): what a song's record says per check, as P (pass), p
// (partial), F (fail) or - (not run). Pure, so the rules can be read in one place. The plan is "Deep test plan" in
// doc/CORPUS.md; the run records what it saw, and these rules only sort it.

export type Verdict = 'P' | 'p' | 'F' | '-';

export interface LaneRecord {
	chain: string;
	clips: number;
	form?: string;
	generated?: boolean;
	reason?: string;
}

export interface SongRecord {
	slug: string;
	group: 'corpus' | 'control' | 'proposal';
	evaluated: boolean;
	error?: string;
	problems: string[];
	/** The loudest meter reading per strip, dBFS. */
	levels: Record<string, number>;
	/** Instruments the code names: parts, and members of a part's top-level stack. */
	expectedParts: number;
	lanes: LaneRecord[];
	strips: number;
	members: number;
	sections: string[];
	codeHasArrange: boolean;
	session?: { drawn: boolean; launched?: boolean; landed?: boolean };
	rack: { part: string; cards: number; generic: number; error?: string }[];
	clipEditors: { part: string; editable?: boolean; reason?: string; kind?: string; error?: string }[];
	roundTrip: { view: string; ok: boolean; refused?: string; outsideChanged?: boolean; stillPlays?: boolean; error?: string; changed?: string }[];
	cpu?: number;
	sampleMs?: number;
	seconds: number;
	verdicts?: Record<string, Verdict>;
}

export const CHECKS = ['evaluates', 'sounds', 'parts', 'clips', 'sections', 'session', 'rack', 'faders', 'clipEditors', 'roundTrip', 'cpu'] as const;

const SILENT_DB = -60;
/** Budget of doc/PERFORMANCE.md for a playing song: the engine's renderer, in percent of one core. */
const CPU_BUDGET = 100;

export function verdicts(r: SongRecord): Record<string, Verdict> {
	if (!r.evaluated) return Object.fromEntries(CHECKS.map((c) => [c, c === 'evaluates' ? 'F' : '-']));
	return {
		evaluates: r.problems.length ? 'p' : 'P',
		sounds: soundsVerdict(r),
		parts: partsVerdict(r),
		clips: clipsVerdict(r),
		sections: sectionsVerdict(r),
		session: !r.session ? '-' : r.session.launched === false || r.session.landed === false ? 'F' : r.session.drawn ? 'P' : 'F',
		rack: !r.rack.length ? '-' : r.rack.some((x) => x.cards === 0) ? 'F' : r.rack.some((x) => x.generic > 0) ? 'p' : 'P',
		faders: r.strips === 0 ? 'F' : r.strips + r.members >= r.expectedParts ? 'P' : 'p',
		clipEditors: clipEditorsVerdict(r),
		roundTrip: roundTripVerdict(r),
		cpu: r.cpu === undefined || r.cpu === null ? '-' : r.cpu <= CPU_BUDGET ? 'P' : r.cpu <= CPU_BUDGET * 1.5 ? 'p' : 'F',
	};
}

function soundsVerdict(r: SongRecord): Verdict {
	const loud = Object.values(r.levels).filter((db) => db > SILENT_DB).length;
	if (!loud) return 'F';
	return loud >= Math.min(r.strips, Object.keys(r.levels).length) ? 'P' : 'p';
}

function partsVerdict(r: SongRecord): Verdict {
	if (r.lanes.length >= r.expectedParts) return 'P';
	if (r.lanes.length + r.members >= r.expectedParts || r.lanes.length > 1) return 'p';
	return 'F';
}

function clipsVerdict(r: SongRecord): Verdict {
	const withClips = r.lanes.filter((lane) => lane.clips > 0);
	if (!withClips.length) return 'F';
	if (withClips.length < r.lanes.length) return 'p';
	return withClips.every((lane) => !lane.generated) ? 'P' : 'p';
}

function sectionsVerdict(r: SongRecord): Verdict {
	const named = r.sections.filter((s) => !/^(Loop|Endless|S\d+)@/.test(s));
	if (r.codeHasArrange) return r.sections.length > 1 ? (named.length ? 'P' : 'p') : 'F';
	return 'P';
}

function clipEditorsVerdict(r: SongRecord): Verdict {
	if (!r.clipEditors.length) return '-';
	if (r.clipEditors.some((c) => c.error)) return 'F';
	return r.clipEditors.every((c) => c.editable) ? 'P' : 'p';
}

function roundTripVerdict(r: SongRecord): Verdict {
	if (!r.roundTrip.length) return '-';
	if (r.roundTrip.some((x) => x.outsideChanged || x.stillPlays === false)) return 'F';
	return r.roundTrip.every((x) => x.ok) ? 'P' : 'p';
}
