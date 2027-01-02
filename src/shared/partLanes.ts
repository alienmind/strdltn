// The tracks and lanes of the Arrangement and the Session, one per part of the song (songParts.ts): a labeled part,
// or a member of a part's `stack(...)`. A part's clips come from the code where it says when it plays (our clip form,
// partClips.ts; the forms of other authors, partRuns.ts), else from what the engine sampled. Every lane can be edited:
// a part with no form gets one on its first cut (runGestures.ts). Only code that does not parse leaves a lane alone.
import { type ActivityReport, type ArrangementTrack, buildLanes, type Lane, laneKey, runLane, songBars } from './arrangement.ts';
import type { AstNode as Node } from './ast.ts';
import { chainStatements, expressionOf, type MixerModel, readChains } from './chains.ts';
import type { ArrangementSection } from './controls.ts';
import { keepPreviews } from './keepPreviews.ts';
import { isMemberSoloed } from './memberSolo.ts';
import { generatedClips } from './generatedClips.ts';
import { loopRuns, partForms, placeRuns } from './partClips.ts';
import { arrangeForm } from './arrangeCut.ts';
import { partRuns } from './partRuns.ts';
import { placeSelector, repeatRuns } from './runSelector.ts';
import { playingRuns } from './runGestures.ts';
import { isAudioPart } from './takeClip.ts';
import { type SongPart, songParts } from './songParts.ts';

export interface PartLanes {
	parts: SongPart[];
	tracks: ArrangementTrack[];
	lanes: Lane[];
}

/** What a gesture needs of a part: its expression, where its top-level statement starts, and its name. */
export function partSpan(code: string, part: SongPart): { expression: Node; statement: number; name: string } | undefined {
	const expression = partExpression(code, part);
	const statement = expression && chainStatements(code)[part.chain];
	return statement ? { expression, statement: statement.start, name: part.name } : undefined;
}

/** The expression of a part: its chain's, or its member's. Undefined when the code does not parse. */
export function partExpression(code: string, part: SongPart): Node | undefined {
	let statement: Node | undefined;
	try {
		statement = chainStatements(code)[part.chain];
	} catch {
		return undefined;
	}
	if (!statement) return undefined;
	const expression = expressionOf(statement);
	if (part.member === undefined) return expression;
	let found: Node | undefined;
	const visit = (node: Node) => {
		if (found || !node || typeof node !== 'object') return;
		if (node.start === part.from && node.end === part.to && typeof node.type === 'string' && node.type !== 'ExpressionStatement') found = node;
		for (const key in node) if (key !== 'type' && key !== 'start' && key !== 'end') [node[key]].flat().forEach((child) => child && typeof child.type === 'string' && visit(child));
	};
	visit(expression);
	return found;
}

function track(model: MixerModel, part: SongPart): ArrangementTrack {
	const chain = model.chains[part.chain]!;
	if (part.member === undefined) return { label: chain.label, name: chain.name, color: chain.color, muted: chain.muted, solo: chain.solo };
	const member = model.members[part.member];
	return { label: part.key, name: part.name, color: chain.color, muted: chain.muted || !!member?.muted, solo: isMemberSoloed(model, part.member) };
}

/** The lane of one part. */
function lane(code: string, part: SongPart, form: ReturnType<typeof partForms>[number] | undefined, sections: ArrangementSection[], report: ActivityReport | undefined, built: Lane[]): Lane {
	const match = <T extends { chain: string }>(list: T[]) => list.find((l) => l.chain === part.key) ?? list.find((l) => laneKey(l.chain) === laneKey(part.key));
	const total = songBars(sections);
	if (part.member === undefined && form?.form === 'clips') {
		const { runs, clips, total: bars } = form.clips;
		// A selector shorter than the song loops: every pass is drawn, as it plays and as a gesture then writes it.
		const ours = runLane(part.key, placeRuns(loopRuns(runs, total)), sections, report?.sampled ?? [], report && match(report.chains));
		return { ...ours, form: 'clips', keys: clips.map((c) => c.key), ...(isAudioPart(code, part.chain) ? { audio: true } : {}), ...(bars !== total ? { mismatch: bars } : {}) };
	}
	const expression = partExpression(code, part);
	const runs = expression && partRuns(code, expression);
	if (runs) {
		const placed = playingRuns(runs, total).map((r) => ({ ...r, start: r.start, bars: r.bars }));
		const ours = runLane(part.key, placed, sections, report?.sampled ?? [], report && match(report.chains));
		return { ...ours, form: 'runs', keys: runs.keys };
	}
	const arranged = expression ? arrangeForm(code, expression) : undefined;
	if (arranged) {
		const length = Math.max(total, arranged.runs.reduce((sum, r) => sum + r.bars, 0));
		const placed = placeSelector(repeatRuns(arranged.runs, length)).flatMap((r) => (r.key ? [{ key: r.key, start: r.start, bars: r.bars }] : []));
		return { ...runLane(part.key, placed, sections, report?.sampled ?? [], report && match(report.chains)), form: 'runs', keys: arranged.keys };
	}
	const sampled = match(built);
	if (!expression) return { ...(sampled ?? { chain: part.key, clips: [] }), reason: 'the code does not parse right now' };
	const clips = sampled ? sampled.clips : part.member === undefined ? generatedClips(code, part.chain, sections, total) : generatedClips('', 0, sections, total);
	return { ...(sampled ?? {}), chain: part.key, clips, form: form?.form === 'plain' && part.member === undefined ? 'plain' : 'runs' };
}

/** The lanes of the text the engine sampled, read once per report. */
const sampledLanes = new WeakMap<ActivityReport, Lane[]>();

function lanesOfReport(report: ActivityReport, code: string): Lane[] {
	const known = sampledLanes.get(report);
	if (known) return known;
	const model = readChains(code);
	const lanes = 'error' in model ? [] : lanesNow(code, model, report.sections, report).lanes;
	sampledLanes.set(report, lanes);
	return lanes;
}

// The engine's copy of the code has no carriage returns.
const sameCode = (a: string, b: string) => a === b || a.replaceAll('\r', '') === b.replaceAll('\r', '');

/** Tracks and lanes of every part. After an edit the clips keep their pictures until the engine samples the new text. */
export function partLanes(code: string, model: MixerModel, sections: ArrangementSection[], report: ActivityReport | undefined): PartLanes {
	const now = lanesNow(code, model, sections, report);
	if (report?.code === undefined || sameCode(report.code, code)) return now;
	return { ...now, lanes: keepPreviews(now.lanes, lanesOfReport(report, report.code)) };
}

/** Tracks and lanes, matched to the engine's sampling by key. */
function lanesNow(code: string, model: MixerModel, sections: ArrangementSection[], report: ActivityReport | undefined): PartLanes {
	const parts = songParts(code);
	const forms = partForms(code);
	const built = report ? buildLanes(report) : [];
	return {
		parts,
		tracks: parts.map((part) => track(model, part)),
		lanes: parts.map((part) => lane(code, part, forms[part.chain], sections, report, built)),
	};
}
