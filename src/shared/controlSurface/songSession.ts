// A song read for a control surface: the Session's cells from its lanes, what plays from the clock and the launches, and
// the level of each part from its `.gain(...)`.
import { type ArrangementTrack, type Lane, sectionAt } from '../arrangement.ts';
import { type MixerSlider, readChains } from '../chains.ts';
import type { ClipLaunchView } from '../clipLaunch.ts';
import type { ArrangementSection, ClockSnapshot } from '../controls.ts';
import { rackCps } from '../rack/songFacts.ts';
import { columnCells, sessionRows } from '../sessionGrid.ts';
import { gainTexts, type SongPart, songParts } from '../songParts.ts';
import type { Level } from './levels.ts';
import type { SurfaceSession } from './sessionPads.ts';

/** What a song has on the pads before any time passes; `withTime` adds what plays. */
export type SongSession = Omit<SurfaceSession, 'position'> & { lanes: Lane[]; sections: ArrangementSection[] };

export function surfaceSession(key: string, tracks: ArrangementTrack[], lanes: Lane[], sections: ArrangementSection[], code = ''): SongSession {
	const model = readChains(code);
	const rows = sessionRows(sections, lanes);
	return {
		key,
		playing: false,
		cps: rackCps('error' in model ? undefined : model.tempo, undefined),
		parts: tracks.map(({ name, color, muted }, column) => ({ name: name || 'song', muted, ...(color ? { color } : {}), ...(lanes[column]?.audio ? { audio: true } : {}) })),
		rows,
		cells: tracks.map((_, column) => columnCells(lanes[column], sections, rows)),
		scene: -1,
		launches: new Map(),
		launchRows: new Map(),
		lanes,
		sections,
	};
}

/** The Session at one moment, with the song it was read from. */
export type TimedSession = SurfaceSession & Pick<SongSession, 'lanes' | 'sections'>;

export interface SessionTime {
	playing: boolean;
	clock?: Pick<ClockSnapshot, 'cycle' | 'cps' | 'at'>;
	launches: readonly ClipLaunchView[];
	launchRows: ReadonlyMap<number, number>;
	/** The scene that waits, and the cycle it lands on. */
	queued?: { section: number; at: number };
	/** The take of a microphone: its column and its scene. */
	taking?: { chain: number; section: number };
}

/** The Session of a song at `now` (milliseconds): the clock comes a few times a second and is carried on from there. */
export function withTime(song: SongSession, time: SessionTime, now = Date.now()): TimedSession {
	const { clock, queued } = time;
	const position = time.playing && clock ? clock.cycle + ((now - clock.at) / 1000) * clock.cps : undefined;
	const launches = new Map<number, ClipLaunchView>();
	for (const launch of time.playing ? time.launches : []) {
		const column = song.lanes.findIndex((lane) => lane.chain === launch.chain);
		if (column >= 0) launches.set(column, launch);
	}
	return {
		...song,
		playing: time.playing,
		...(position === undefined ? {} : { position }),
		...(clock ? { cps: clock.cps } : {}),
		scene: position === undefined ? -1 : sectionAt(song.sections, position),
		...(time.playing && queued ? { queuedScene: queued.section } : {}),
		launches,
		...(time.taking ? { taking: { column: time.taking.chain, section: time.taking.section } } : {}),
		launchRows: time.launchRows,
	};
}

/** The part of a column with its level; `slider` when its gain is one. */
export interface PartLevel {
	part: SongPart;
	level: Level;
	slider?: MixerSlider;
}

function sliderLevel(part: SongPart, slider: MixerSlider, live: number | undefined): PartLevel {
	const { min, max, step } = slider;
	return { part, slider, level: { kind: 'slider', value: live ?? slider.value, min, max, ...(step === undefined ? {} : { step }) } };
}

/** The slider's value now: newer than the number in the code for the moment a control moves it. */
export type LiveValue = (slider: number) => number | undefined;

export interface SongLevels {
	/** The level of the part in `column` of the Session. */
	of(column: number, live?: LiveValue): PartLevel | undefined;
	/** The index of the slider whose number starts at `from`. */
	sliderAt(from: number): number | undefined;
}

/** Reads the levels of a song's parts. The code is parsed once, here. */
export function songLevels(code: string): SongLevels {
	const model = readChains(code);
	if ('error' in model) return { of: () => undefined, sliderAt: () => undefined };
	const parts = songParts(code);
	const written = gainTexts(code);
	const of: SongLevels['of'] = (column, live = () => undefined) => {
		const part = parts[column];
		if (!part) return undefined;
		const index = part.member === undefined ? model.chains[part.chain]?.gain : model.members[part.member]?.gain;
		const slider = index === undefined ? undefined : model.sliders[index];
		if (slider) return sliderLevel(part, slider, live(slider.index));
		if (part.member !== undefined) return { part, level: { kind: 'none', reason: 'a member of a stack needs a slider in its gain' } };
		// A gain that is a pattern gets a slider that scales it, from full level; no gain at all is full level.
		const text = written[part.chain];
		const value = text === undefined ? 1 : Number(text);
		return { part, level: { kind: 'fixed', value: Number.isFinite(value) ? value : 1 } };
	};
	return { of, sliderAt: (from) => model.sliders.find((slider) => slider.from === from)?.index };
}
