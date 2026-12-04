// The visuals of the song's webview under the sound's budget (src/webview/soundGovernor.ts): the frame-rate setting is
// the ceiling, and while the song sounds here the painters, the inline widgets, Hydra and the meters of the Faders and
// the Rack step down when the output underruns. A silent webview (its song sounds in the engine page) has nothing to
// guard: the page runs its own.
import { budgetSlowdown, type StageBudget } from '../shared/stageBudget';
import { SoundGovernor } from './soundGovernor';

export interface VisualBudgetDeps {
	context(): AudioContext;
	visuals: { setFrameRate(fps: number): void; setWanted(wanted: boolean): void };
	meters: { slow(factor: number): void };
	note(line: string): void;
	/** See SoundGovernorDeps.strain. */
	strain?(): number;
}

export class VisualBudget {
	private readonly governor: SoundGovernor;

	constructor(private readonly deps: VisualBudgetDeps) {
		this.governor = new SoundGovernor({ context: deps.context, apply: (budget) => this.apply(budget), note: deps.note, strain: deps.strain }, undefined);
	}

	/** `strdltn.visuals.frameRate`: the most the visuals draw, also when the sound has room. */
	setFrameRate(fps: number): void {
		this.governor.setCeiling(fps);
	}

	setWanted(wanted: boolean): void {
		this.deps.visuals.setWanted(wanted);
	}

	/** The song started or stopped, and whether its sound is made here. */
	toggled(sounding: boolean): void {
		if (sounding) this.governor.start();
		else this.governor.stop();
	}

	private apply(budget: StageBudget): void {
		this.deps.visuals.setFrameRate(budget.fps);
		this.deps.meters.slow(budgetSlowdown(budget));
	}
}
