// The engine page doubles as the stage: Hydra and the full-page painters (`.scope()`, `.pianoroll()`, `all(...)`)
// draw on a canvas the size of the window. The painters and Hydra run through the same Visuals of the song's webview
// (src/webview/visuals.ts), so they cost what they cost there; with visuals off they stay gated, as under the
// Arrangement in the extension: Hydra still loads (a song's Hydra code needs its globals) but never renders.
import * as strudelCore from '@strudel/core';
import * as strudelDraw from '@strudel/draw';
import * as strudelHydra from '@strudel/hydra';
import type { Framer } from '../webview/drawClock';
import type { DrawerState } from '../webview/drawerFrame';
import { Visuals } from '../webview/visuals';
import { StageGovernor } from './stageGovernor';

/** How far back and ahead the painters of `.onPaint` see, cycles: what our webview gives StrudelMirror. */
const DRAW_TIME: [number, number] = [-2, 2];

/** The inline widgets of upstream's editor. With no editor they draw nowhere, so they cost nothing and return the pattern. */
const INLINE_WIDGETS = ['_scope', '_pianoroll', '_punchcard', '_spiral', '_pitchwheel', '_spectrum'];

type Scheduler = DrawerState['scheduler'];

/** The part of upstream's Drawer (@strudel/draw) this page calls. */
interface Drawer extends DrawerState {
	framer: Framer;
	setDrawTime(drawTime: [number, number]): void;
	invalidate(scheduler: Scheduler): void;
	start(scheduler: Scheduler): void;
	stop(): void;
}
type StrudelPattern = { getPainters(): unknown[] };
/** The copy of the code on the stage (src/engine/stageCode.ts): its notes light up on the Drawer's frames. */
export interface CodeMarks {
	highlight(haps: unknown[], time: number): void;
	evaluated(code: string, locations: [number, number][]): void;
}

/** How the stage draws: at all, at most how many frames a second, and whether it gives way to the sound. */
export interface StageOptions {
	shown: boolean;
	fps: number;
	adapt: boolean;
	code?: CodeMarks;
	/** `?meters=`: ms between the Faders' frames, 0 for none (src/engine/pageAudio.ts). */
	meterMs?: number;
}

type Painter = (context: CanvasRenderingContext2D, time: number, haps: unknown[], drawTime: [number, number]) => void;

export class Stage {
	private readonly visuals: Visuals;
	private readonly drawer: Drawer;
	private readonly governor: StageGovernor;

	constructor(
		private readonly replId: string,
		private readonly options: StageOptions,
		warn: (message: string) => void,
		context: () => AudioContext,
	) {
		this.visuals = new Visuals(strudelCore as unknown as ConstructorParameters<typeof Visuals>[0], warn);
		this.governor = new StageGovernor(context, (fps) => this.visuals.setFrameRate(fps), options.fps);
		this.visuals.setFrameRate(this.governor.state.fps);
		const drawContext: CanvasRenderingContext2D = strudelDraw.getDrawContext();
		// The callback is never called: Visuals runs the Drawer's frame itself (src/webview/drawerFrame.ts).
		this.drawer = new strudelDraw.Drawer(() => undefined, DRAW_TIME) as Drawer;
		const drawer = this.drawer;
		this.visuals.install({
			drawer,
			highlight: (haps, time) => options.code?.highlight(haps, time),
			onDraw: (haps, time, painters) => (painters as Painter[]).forEach((painter) => painter(drawContext, time, haps, drawer.drawTime)),
		});
		this.visuals.setCodeShown(options.shown);
		for (const name of INLINE_WIDGETS) {
			(strudelCore.Pattern.prototype as Record<string, unknown>)[name] = function (this: unknown) {
				return this;
			};
		}
	}

	/** Upstream's initHydra, with Hydra's render loop behind the visuals' gate. */
	readonly initHydra = (options?: unknown) => this.visuals.wrapInitHydra(strudelHydra.initHydra)(options);

	/** The frame rate the stage draws at now, and how often the sound made it lower it. */
	get budget(): { fps: number; lowered: number } {
		return this.governor.state;
	}

	beforeEval(): void {
		strudelDraw.cleanupDraw(true, this.replId);
		this.visuals.beforeEval();
	}

	/** As StrudelMirror does after an evaluation: the painters of the new pattern, the Drawer's haps from now, the marks of the code. */
	afterEval(pattern: StrudelPattern, scheduler: Scheduler, code: string, locations: [number, number][]): void {
		this.options.code?.evaluated(code, locations);
		this.visuals.afterEval(true);
		this.drawer.setDrawTime(pattern.getPainters().length ? DRAW_TIME : [0, 0]);
		this.drawer.invalidate(scheduler);
	}

	evalFailed(): void {
		this.visuals.afterEval(false);
	}

	toggled(started: boolean, scheduler: Scheduler): void {
		this.visuals.setPlaying(started);
		if (started) {
			if (this.options.shown && this.options.adapt) this.governor.start();
			this.drawer.start(scheduler);
			return;
		}
		this.governor.stop();
		this.drawer.stop();
		strudelDraw.cleanupDraw(true, this.replId);
	}
}

/**
 * `slider(value, min, max)` in a song: upstream's transpiler rewrites it to `sliderWithID(id, value, min, max)`, which
 * @strudel/codemirror defines for its slider widgets. The same here without an editor: the value at evaluation, read
 * when the pattern is queried, so that a controller can move it later.
 */
export class Sliders {
	readonly values = new Map<string, number>();

	readonly sliderWithID = (id: string, value: number) => {
		this.values.set(id, value);
		return strudelCore.ref(() => this.values.get(id));
	};

	/** A live move of a slider of the evaluated code, by its id; false for an id that code does not have. */
	set(id: string, value: number): boolean {
		if (!this.values.has(id)) return false;
		this.values.set(id, value);
		return true;
	}
}
