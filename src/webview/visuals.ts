// The visuals of the song in its engine page: when the painters, the highlight and Hydra draw (see visualsGate).
import { type VisualsState, visualsGate } from '../shared/visualsGate';
import { type DrawCore, DrawClock, type Framer } from './drawClock';
import { type DrawerMirror, drawerFrame } from './drawerFrame';
import { FrameGate } from './frameGate';

/**
 * The hydra-synth a song gets. Upstream's initHydra imports the newest one from unpkg.com, so a new release there could
 * change or break every song; its render loop is also what `FrameGate` was measured with.
 */
const HYDRA_SRC = 'https://unpkg.com/hydra-synth@1.4.0/dist/hydra-synth.js';

export class Visuals {
	private readonly clock: DrawClock;
	private readonly hydra = new FrameGate();
	private readonly state: VisualsState = { playing: false, codeShown: true, wanted: true };
	private fps = 60;
	private mirror: Pick<DrawerMirror, 'highlight'> | undefined;

	/** `note`: what the inline widgets show while the visuals are off. The stage has none. */
	constructor(
		core: DrawCore,
		warn: (message: string) => void,
		private readonly note?: { setWanted(wanted: boolean): void; show(): void },
	) {
		this.clock = new DrawClock(core, warn);
		fullPageCanvas();
	}

	/** Painters, highlight and Hydra at most `fps` frames a second; 60 is every frame. */
	setFrameRate(fps: number): void {
		this.fps = fps;
		this.clock.setFrameRate(fps);
		this.capHydra();
	}

	/**
	 * hydra-synth reads the global `fps` on every tick of its loop and renders only that often; unset, every frame. A new
	 * Hydra (each `initHydra` after a Stop cleared it) sets the global back to its own undefined: set again after it.
	 */
	private capHydra(): void {
		(globalThis as { fps?: number }).fps = this.fps >= 60 ? undefined : this.fps;
	}

	/** Takes over the painters and the Drawer of a new StrudelMirror. */
	install(mirror: DrawerMirror & { drawer: { framer: Framer } }): void {
		this.mirror = mirror;
		this.clock.install(mirror.drawer.framer, drawerFrame(mirror));
		this.apply();
	}

	/** Upstream's initHydra for the song's scope: a pinned hydra-synth unless the song names one, its render loop through the gate. */
	wrapInitHydra<T>(initHydra: (options?: unknown) => Promise<T>): (options?: unknown) => Promise<T> {
		return async (options) => {
			const hydra = await this.hydra.during(() => initHydra({ src: HYDRA_SRC, ...(options as object | undefined) }));
			this.capHydra();
			return hydra;
		};
	}

	/** Before an evaluation: the new code draws its painters again. */
	beforeEval(): void {
		this.clock.evaluating();
	}

	/** After it: on success the painters the new code dropped end; on an error the old ones go on. */
	afterEval(ok: boolean): void {
		this.clock.evaluated(ok);
		if (!this.state.wanted) this.note?.show();
	}

	setPlaying(playing: boolean): void {
		this.state.playing = playing;
		if (!playing) this.clock.stopPainters();
		this.apply();
	}

	/** `strdltn.visuals.inEditor`: off, nothing draws and nothing runs for it. */
	setWanted(wanted: boolean): void {
		if (this.state.wanted === wanted) return;
		this.state.wanted = wanted;
		this.apply();
		// The paused loop leaves its last frame: the notes that sounded then would stay lit.
		if (!wanted) this.mirror?.highlight([], 0);
		this.note?.setWanted(wanted);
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

/**
 * The full-page Strudel canvas (`#test-canvas`, where `all(...)` painters draw and which Hydra's `feedStrudel` reads),
 * made at a pixel ratio of 1 before upstream's `getDrawContext` makes it at the display's. Hydra samples it at that
 * ratio anyway, and the inline widgets keep their own canvases at full resolution. Measured: the song tab's total CPU
 * 186 -> 173 percent of a core. Upstream's `animate()` sizes its drawing by the display ratio and comes out too large
 * on this canvas on a HiDPI screen; the painters that read `canvas.width` (`pianoroll`, `scope`) do not.
 */
function fullPageCanvas(): void {
	if (document.getElementById('test-canvas')) return;
	const canvas = document.createElement('canvas');
	canvas.id = 'test-canvas';
	canvas.style.cssText = 'pointer-events:none;width:100%;height:100%;position:fixed;top:0;left:0';
	const fit = () => {
		canvas.width = window.innerWidth;
		canvas.height = window.innerHeight;
	};
	fit();
	document.body.prepend(canvas);
	let timer: ReturnType<typeof setTimeout> | undefined;
	window.addEventListener('resize', () => {
		clearTimeout(timer);
		timer = setTimeout(fit, 200);
	});
}
