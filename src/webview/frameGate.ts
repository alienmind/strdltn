// hydra-synth runs its render loop through raf-loop, whose `raf` takes its own reference to
// window.requestAnimationFrame when the bundle is evaluated, and the loop handle is not kept anywhere
// (hydra-synth 1.4.0 `loop(this.tick).start()`). So nothing outside can stop it, and it renders its outputs
// and copies the Strudel canvas into a texture on every frame, also with the song stopped or the code covered.
// The gate is the function that bundle sees as requestAnimationFrame: while closed it parks the callback
// instead of asking for a frame, so the loop costs nothing and the canvas keeps its last picture; open()
// hands the parked callbacks to the real requestAnimationFrame.

type FrameCallback = (time: number) => void;

export class FrameGate {
	private closed = false;
	/** Loads in progress: every request passes, as it may come from any code of the page (CodeMirror's measure). */
	private loading = 0;
	private readonly parked = new Map<number, FrameCallback>();
	private nextId = -1;
	private readonly realRequest = window.requestAnimationFrame.bind(window);
	private readonly realCancel = window.cancelAnimationFrame.bind(window);
	/** The page's own functions while a load has put the gate in their place. */
	private saved: { request: typeof window.requestAnimationFrame; cancel: typeof window.cancelAnimationFrame } | undefined;

	readonly request = (callback: FrameCallback): number => {
		if (!this.closed || this.loading > 0) return this.realRequest(callback);
		const id = this.nextId--;
		this.parked.set(id, callback);
		return id;
	};

	readonly cancel = (id: number): void => {
		if (id < 0) this.parked.delete(id);
		else this.realCancel(id);
	};

	set open(open: boolean) {
		if (open === !this.closed) return;
		this.closed = !open;
		if (!open) return;
		const waiting = [...this.parked.values()];
		this.parked.clear();
		for (const callback of waiting) this.realRequest(callback);
	}

	/**
	 * Runs `load` with window.requestAnimationFrame replaced by the gate, so a library evaluated during it
	 * (hydra-synth, imported by upstream's initHydra) keeps the gate as its requestAnimationFrame. Calls made by
	 * other code in the meantime go through the gate too, so it parks nothing until the load is done. Loads may
	 * overlap (a second evaluation while the first still fetches hydra-synth): the page's own functions come back
	 * when the last one ends.
	 */
	async during<T>(load: () => Promise<T>): Promise<T> {
		if (this.loading++ === 0) {
			this.saved = { request: window.requestAnimationFrame, cancel: window.cancelAnimationFrame };
			window.requestAnimationFrame = this.request;
			window.cancelAnimationFrame = this.cancel;
		}
		try {
			return await load();
		} finally {
			if (--this.loading === 0 && this.saved) {
				window.requestAnimationFrame = this.saved.request;
				window.cancelAnimationFrame = this.saved.cancel;
				this.saved = undefined;
			}
		}
	}
}
