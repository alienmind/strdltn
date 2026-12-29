// A song without sound for the control surface page: ten parts over six sections, a clock, launches that wait for the
// next bar line as the engine's do, and a level per part.
import type { ArrangementTrack, Lane } from '../../src/shared/arrangement.ts';
import type { ClipLaunchView } from '../../src/shared/clipLaunch.ts';
import type { SurfaceHost } from '../../src/shared/controlSurface/controller.ts';
import type { Level } from '../../src/shared/controlSurface/levels.ts';
import type { SurfaceSession } from '../../src/shared/controlSurface/sessionPads.ts';
import { surfaceSession, withTime } from '../../src/shared/controlSurface/songSession.ts';

const CPS = 0.5;
const PARTS: [name: string, color: string, rests: number[]][] = [
	['kick', '#ff5a5a', [2]],
	['snare', '#ff9f40', [0, 2]],
	['hh', '#ffe14a', [0]],
	['oh', '#b6f04a', [0, 1, 2]],
	['clap', '#4ae07a', [0, 5]],
	['bass', '#40d0e0', [2]],
	['growl', '#4a8cff', [0, 1]],
	['pad', '#8a6aff', [3]],
	['lead', '#e06aff', [0, 1, 5]],
	['fx', '#ff6ab8', [1, 3, 4]],
];
export const SECTIONS = ['INTRO', 'BUILD', 'BREAK', 'DROP', 'DROP 2', 'OUTRO'].map((label, i) => ({ label, start: i * 4, cycles: 4 }));
const LENGTH = SECTIONS.length * 4;

export const TRACKS: ArrangementTrack[] = PARTS.map(([name, color]) => ({ label: `$${name}`, name, color, muted: false, solo: false }));
export const LANES: Lane[] = PARTS.map(([name, , rests]) => ({
	chain: name,
	clips: SECTIONS.flatMap((s, section) => (rests.includes(section) ? [] : [{ section, start: s.start, bars: 4, density: [1, 0.6, 1, 0.8], notes: [], ticks: [0, 0.25, 0.5, 0.75], pitched: false }])),
}));

export class PageSong implements SurfaceHost {
	readonly levels: Level[] = TRACKS.map((_, i) => (i === 9 ? { kind: 'none', reason: 'it has no slider' } : { kind: 'slider', value: 0.8, min: 0, max: 1 }));
	playing = false;
	queued?: { section: number; at: number };
	launches: ClipLaunchView[] = [];
	readonly rows = new Map<number, number>();
	private readonly song = surfaceSession('page', TRACKS, LANES, SECTIONS);
	private base = { cycle: 0, at: 0 };
	private readonly changed: () => void;
	private readonly tell: (text: string) => void;
	private readonly moved: () => void;

	constructor(changed: () => void, tell: (text: string) => void, moved: () => void) {
		this.changed = changed;
		this.tell = tell;
		this.moved = moved;
	}

	clock() {
		if (this.queued && this.cycleNow() >= this.queued.at) {
			this.base = { cycle: SECTIONS[this.queued.section]!.start + this.cycleNow() - this.queued.at, at: Date.now() };
			this.queued = undefined;
			this.changed();
		}
		return { cycle: this.cycleNow(), cps: CPS, at: Date.now() };
	}

	private cycleNow(): number {
		return this.playing ? this.base.cycle + ((Date.now() - this.base.at) / 1000) * CPS : 0;
	}

	session(): SurfaceSession {
		return withTime(this.song, { playing: this.playing, clock: this.clock(), launches: this.launches, launchRows: this.rows, ...(this.queued ? { queued: this.queued } : {}) });
	}

	launchScene(section: number): void {
		this.launches = [];
		this.rows.clear();
		if (this.playing) this.queued = { section, at: Math.floor(this.cycleNow()) + 1 };
		else this.start(SECTIONS[section]!.start);
		this.changed();
	}

	launchPart: SurfaceHost['launchPart'] = (column, press, row) => {
		if (!this.playing) return this.say('play the song to launch one clip');
		const chain = TRACKS[column]!.name;
		const launch = { chain, at: Math.floor(this.cycleNow()) + 1, ...(press === 'stop' ? {} : press) };
		this.launches = [...this.launches.filter((l) => l.chain !== chain), launch];
		this.rows.set(column, row);
		this.changed();
	};

	private start(cycle: number): void {
		this.playing = true;
		this.base = { cycle: cycle % LENGTH, at: Date.now() };
	}

	transport(action: 'play' | 'stop'): void {
		if (action === 'play') this.start(0);
		else {
			this.playing = false;
			this.queued = undefined;
			this.launches = [];
		}
		this.changed();
	}

	level = (column: number): Level => this.levels[column]!;

	setLevel(column: number, value: number): void {
		const level = this.levels[column];
		if (level?.kind === 'slider') this.levels[column] = { ...level, value };
		this.changed();
	}

	waiting(column: number, value: number | undefined): void {
		if (value !== undefined) this.say(`${TRACKS[column]!.name} waits: the fader is at ${value.toFixed(2)}`);
	}

	say(text: string): void {
		this.tell(text);
	}

	ringMoved(): void {
		this.moved();
	}
}
