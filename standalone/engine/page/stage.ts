// The engine page doubles as the stage: Hydra and the full-page painters (`.scope()`, `.pianoroll()`, `all(...)`)
// draw on a canvas the size of the window. The painters and Hydra run through the same Visuals of the song's webview
// (src/webview/visuals.ts), so they cost what they cost there; with visuals off they stay gated, as under the
// Arrangement in the extension: Hydra still loads (a song's Hydra code needs its globals) but never renders.
import * as strudelCore from '@strudel/core';
import * as strudelDraw from '@strudel/draw';
import * as strudelHydra from '@strudel/hydra';
import type { Framer } from '../../../src/webview/drawClock';
import type { DrawerState } from '../../../src/webview/drawerFrame';
import { Visuals } from '../../../src/webview/visuals';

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
type Painter = (context: CanvasRenderingContext2D, time: number, haps: unknown[], drawTime: [number, number]) => void;

export class Stage {
	private readonly visuals: Visuals;
	private readonly drawer: Drawer;

	constructor(
		private readonly replId: string,
		shown: boolean,
		warn: (message: string) => void,
	) {
		this.visuals = new Visuals(strudelCore as unknown as ConstructorParameters<typeof Visuals>[0], warn);
		const drawContext: CanvasRenderingContext2D = strudelDraw.getDrawContext();
		// The callback is never called: Visuals runs the Drawer's frame itself (src/webview/drawerFrame.ts).
		this.drawer = new strudelDraw.Drawer(() => undefined, DRAW_TIME) as Drawer;
		const drawer = this.drawer;
		this.visuals.install({
			drawer,
			// No code on this page, so nothing to highlight.
			highlight: () => undefined,
			onDraw: (haps, time, painters) => (painters as Painter[]).forEach((painter) => painter(drawContext, time, haps, drawer.drawTime)),
		});
		this.visuals.setCodeShown(shown);
		for (const name of INLINE_WIDGETS) {
			(strudelCore.Pattern.prototype as Record<string, unknown>)[name] = function (this: unknown) {
				return this;
			};
		}
	}

	/** Upstream's initHydra, with Hydra's render loop behind the visuals' gate. */
	readonly initHydra = (options?: unknown) => this.visuals.wrapInitHydra(strudelHydra.initHydra)(options);

	beforeEval(): void {
		strudelDraw.cleanupDraw(true, this.replId);
		this.visuals.beforeEval();
	}

	/** As StrudelMirror does after an evaluation: the painters of the new pattern, and the Drawer's haps from now. */
	afterEval(pattern: StrudelPattern, scheduler: Scheduler): void {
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
			this.drawer.start(scheduler);
			return;
		}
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
}
