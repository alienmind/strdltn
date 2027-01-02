// What the Arrangement and the Session show, as text and numbers for the integration test.
import type { ActivityReport, ArrangementTrack, FromArrangement, JumpState, Lane } from '../shared/arrangement';
import type { AutomationView } from '../shared/automation';
import type { ClipLaunchView } from '../shared/clipLaunch';
import type { ArrangementSection } from '../shared/controls';

interface LaneSummary {
	chain: string;
	clips: number;
	spans: string[];
	form?: string;
	generated?: boolean;
	reason?: string;
	keys?: string[];
	runs?: string[];
}

interface Summary {
	sections: string[];
	tracks: string[];
	lanes: LaneSummary[];
	sampled: boolean;
	ms?: number;
	automationLanes: number;
	automationPoints: number;
}

export interface ArrangementNow extends Summary {
	song?: string;
	launches: ClipLaunchView[];
	state?: Extract<FromArrangement, { type: 'state' }>;
	jumps: JumpState[];
	pages: number;
}

export function summary({ tracks, lanes, sections, report, automation }: { tracks: ArrangementTrack[]; lanes: Lane[]; sections: ArrangementSection[]; report?: ActivityReport; automation?: AutomationView }): Summary {
	return {
		sections: sections.map((s) => `${s.label}@${s.start}+${s.cycles}`),
		tracks: tracks.map((t) => t.label),
		lanes: lanes.map((lane) => ({ chain: lane.chain, clips: lane.clips.length, spans: lane.clips.map((c) => `${c.start}+${c.bars}`), form: lane.form, generated: lane.generated, reason: lane.reason, ...(lane.keys ? { keys: lane.keys, runs: lane.clips.map((c) => `${c.key}@${c.start}+${c.bars}`) } : {}) })),
		sampled: !!report,
		ms: report?.ms,
		// From the host, so they are there while the view is closed; the page's own count is in `state`.
		automationLanes: automation?.lanes.length ?? 0,
		automationPoints: automation?.lanes.reduce((sum, lane) => sum + lane.points.length, 0) ?? 0,
	};
}
