// What waits for the boundary of the song's launch quantization (src/shared/quantize.ts) where the song sounds: a clip
// launch (clipLauncher.ts), a scene launch (sectionLaunch.ts) and an evaluation (evalSwitch.ts). The song's webview and
// the engine page (src/engine/songControls.ts) each hold one, so both engines launch and evaluate the same way, and the
// clock they post says when the first of them lands, for the countdown of Music Controls and the Session.
import { firstPending } from '../shared/quantize';
import type { FromWebview } from '../shared/protocol';
import { ClipLauncher, type ClipLauncherDeps, type LaunchScheduler } from './clipLauncher';
import { EvalSwitch, type SwitchPat, type SwitchScheduler } from './evalSwitch';
import { type MovableScheduler, SectionLaunch } from './sectionLaunch';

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

	constructor(deps: LaunchesDeps) {
		const { scheduler, code, post, follows } = deps;
		this.clips = new ClipLauncher({ scheduler, code, post, tag: deps.tag, log: deps.log, ...(follows ? { follows } : {}) });
		this.sections = new SectionLaunch({ scheduler, code, post, clearClips: () => this.clips.clear(), moved: deps.moved, ...(follows ? { follows } : {}) });
		this.evals = new EvalSwitch({ scheduler, playing: () => (this.sections.songPattern ?? scheduler()?.pattern) as SwitchPat | undefined });
	}

	/** Before an evaluation of `code`: the pattern it makes waits for the song's boundary. */
	evaluating(code: string): void {
		this.evals.arm(code);
	}

	/** A stop: what waits is dropped, the next play starts from bar 1 with the newest code. */
	drop(): void {
		this.clips.clear();
		this.sections.drop();
		this.evals.drop();
	}

	/** The cycle the first change that waits lands on, after `now`; undefined when nothing waits. */
	landsAt(now: number): number | undefined {
		return firstPending(now, [this.evals.landsAt, this.sections.landsAt, ...this.clips.landings()]);
	}
}
