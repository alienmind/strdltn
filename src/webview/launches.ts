// What waits for the boundary of the song's launch quantization (src/shared/quantize.ts) where the song sounds: a clip
// launch (clipLauncher.ts), a scene launch (sectionLaunch.ts) and an evaluation (evalSwitch.ts). The song's webview and
// the engine page (src/engine/songControls.ts) each hold one, so both engines launch and evaluate the same way, and the
// clock they post says when the first of them lands, for the countdown of Music Controls and the Session.
import { type EvalTiming, firstPending } from '../shared/quantize';
import type { FromWebview, ToWebview } from '../shared/protocol';
import { ClipLauncher, type ClipLauncherDeps, type LaunchScheduler } from './clipLauncher';
import { EvalSwitch, type SwitchPat, type SwitchScheduler } from './evalSwitch';
import { type MovableScheduler, SectionLaunch } from './sectionLaunch';

/** What the host sends to move the song: a seek, a scene, a clip, Back to Arrangement, the loop brace. */
export type LaunchMessage = Extract<ToWebview, { type: 'seek' | 'launch' | 'launchClip' | 'release' | 'loop' | 'clipsMoved' }>;

const LAUNCHES: readonly string[] = ['seek', 'launch', 'launchClip', 'release', 'loop', 'clipsMoved'] satisfies LaunchMessage['type'][];

export const isLaunchMessage = (message: { type: string }): message is LaunchMessage => LAUNCHES.includes(message.type);

export type LaunchesScheduler = LaunchScheduler & MovableScheduler & SwitchScheduler;

export interface LaunchesDeps {
	scheduler(): LaunchesScheduler | undefined;
	/** The song's code: the launches read their sections and the quantization from it. */
	code(): string;
	post(message: FromWebview): void;
	tag: ClipLauncherDeps['tag'];
	log(message: string): void;
	/** The scheduler moved: its clock goes out again. */
	moved(): void;
	/** True while the song sounds in the engine page: it decides there, and this scheduler follows its clock. */
	follows?(): boolean;
}

export class Launches {
	readonly clips: ClipLauncher;
	readonly sections: SectionLaunch;
	private readonly evals: EvalSwitch;
	/** How the next evaluation lands: `now` when the host asked for it for an edit from a view (`evalTiming`). */
	private nextTiming: EvalTiming = 'boundary';
	/** How the last evaluation landed: a silent webview tells the engine page, which evaluates the same code. */
	timing: EvalTiming = 'boundary';

	constructor(deps: LaunchesDeps) {
		const { scheduler, code, post, follows } = deps;
		this.clips = new ClipLauncher({ scheduler, code, post, tag: deps.tag, log: deps.log, ...(follows ? { follows } : {}) });
		this.sections = new SectionLaunch({ scheduler, code, post, clearClips: () => this.clips.clear(), shiftClips: (cycles) => this.clips.shift(cycles), moved: deps.moved, ...(follows ? { follows } : {}) });
		this.evals = new EvalSwitch({ scheduler, playing: () => (this.sections.songPattern ?? scheduler()?.pattern) as SwitchPat | undefined });
	}

	/** The answer is the bar a clip launch lands on. */
	handle(message: LaunchMessage): Promise<number | undefined> | undefined {
		switch (message.type) {
			case 'seek':
				this.sections.seek(message.cycle);
				return undefined;
			case 'launch':
				this.sections.launch(message.section, message.now);
				return undefined;
			case 'release':
				this.sections.release();
				this.clips.clear();
				return undefined;
			case 'loop':
				this.sections.loop(message.range);
				return undefined;
			case 'clipsMoved':
				this.clips.follow(message.launches);
				return undefined;
			case 'launchClip':
				return this.clips.launch(message);
		}
	}

	/** The host's `play`: the evaluation it starts lands at once for an edit from a view, else on the boundary. */
	next(at: EvalTiming | undefined): void {
		this.nextTiming = at ?? 'boundary';
	}

	/** Before an evaluation of `code`: the pattern it makes waits for the song's boundary, unless a view asked for it. */
	evaluating(code: string): void {
		this.timing = this.nextTiming;
		this.nextTiming = 'boundary';
		this.evals.arm(code, this.timing);
	}

	/** The evaluation went well: the scene that stays goes on in the new song. */
	evaluated(): void {
		this.sections.evaluated(this.evals.landsAt);
	}

	/** A stop: what waits is dropped, the next play starts from bar 1 with the newest code. */
	drop(): void {
		this.clips.clear();
		this.sections.release();
		this.evals.drop();
	}

	/** The cycle the first change that waits lands on, after `now`; undefined when nothing waits. */
	landsAt(now: number): number | undefined {
		return firstPending(now, [this.evals.landsAt, this.sections.landsAt, ...this.clips.landings()]);
	}
}
