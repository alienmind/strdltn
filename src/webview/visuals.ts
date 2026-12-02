// The visuals of the song in its engine page: when the painters, the highlight and Hydra draw (see visualsGate).
import { type VisualsState, visualsGate } from '../shared/visualsGate';
import { type DrawCore, DrawClock, type Framer } from './drawClock';
import { FrameGate } from './frameGate';

export class Visuals {
	private readonly clock: DrawClock;
	private readonly hydra = new FrameGate();
	private readonly state: VisualsState = { playing: false, codeShown: true };

	constructor(core: DrawCore, warn: (message: string) => void) {
		this.clock = new DrawClock(core, warn);
	}

	/** Takes over the painters and the Drawer of a new StrudelMirror. */
	install(drawer: { framer: Framer }): void {
		this.clock.install(drawer.framer);
		this.apply();
	}

	/** Upstream's initHydra for the song's scope: Hydra's render loop goes through the gate. */
	wrapInitHydra<T>(initHydra: (options?: unknown) => Promise<T>): (options?: unknown) => Promise<T> {
		return (options) => this.hydra.during(() => initHydra(options));
	}

	/** Before an evaluation: the new code draws its painters again. */
	beforeEval(): void {
		this.clock.evaluating();
	}

	/** After it: on success the painters the new code dropped end; on an error the old ones go on. */
	afterEval(ok: boolean): void {
		this.clock.evaluated(ok);
	}

	setPlaying(playing: boolean): void {
		this.state.playing = playing;
		if (!playing) this.clock.stopPainters();
		this.apply();
	}

	setCodeShown(shown: boolean): void {
		this.state.codeShown = shown;
		this.apply();
	}

	private apply(): void {
		const gate = visualsGate(this.state);
		this.clock.setPaused(!gate.painters);
		this.hydra.open = gate.hydra;
	}
}
