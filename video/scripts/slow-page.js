// Slows every clock of a page or of a Node process, for a take in slow motion (slow.mjs). Run as text before the page's
// own scripts, so a library that keeps `performance.now` or `requestAnimationFrame` for itself keeps these. Until
// `__slow.set(at, factor)` the clocks run as always; from the moment `at` (the wall clock, in ms) a second lasts `factor`.
// Every process gets the same `at`, so the times they send each other still agree.
//
// Sound: an AudioContext cannot run slower, so the page gets one that is rendered offline, a step at a time. It makes every
// sample however busy the computer is, and what the page records is the sound at its normal speed. Nothing is heard.
(() => {
	const root = globalThis;
	if (root.__slow) return;
	const page = typeof document !== 'undefined';
	const RealDate = Date;
	const wall = Date.now.bind(Date);
	const since = performance.now.bind(performance);
	const later = root.setTimeout.bind(root);
	const cancel = root.clearTimeout.bind(root);
	const origin = performance.timeOrigin;
	let at = Infinity;
	let factor = 1;

	const slowed = (ms) => (ms <= at ? ms : at + (ms - at) / factor);
	const elapsed = (ms) => slowed(origin + ms) - slowed(origin);
	/** How long to wait on the real clock for `ms` of the slowed one. */
	const stretched = (ms) => (Number(ms) || 0) * (wall() >= at ? factor : 1);

	Date.now = () => Math.floor(slowed(wall()));
	root.Date = new Proxy(RealDate, {
		construct: (target, args, as) => Reflect.construct(target, args.length ? args : [RealDate.now()], as === root.Date ? target : as),
		apply: () => new RealDate(RealDate.now()).toString(),
	});
	Object.defineProperty(performance, 'now', { configurable: true, value: () => elapsed(since()) });
	root.setTimeout = Object.assign((run, ms, ...args) => later(run, stretched(ms), ...args), root.setTimeout);

	const contexts = [];
	root.__slow = {
		wall,
		slowed,
		set(moment, by) {
			at = moment;
			factor = by;
		},
		contexts: () => contexts.map((c) => c.report()),
	};

	if (!page) {
		const every = root.setInterval.bind(root);
		root.setInterval = (run, ms, ...args) => every(run, stretched(ms), ...args);
		return;
	}

	// An interval that runs already has to slow down too, so it is a chain of timeouts under the id of the first.
	const chains = new Map();
	root.setInterval = (run, ms, ...args) => {
		let id;
		const next = () => {
			chains.set(id, later(next, Math.max(4, stretched(ms))));
			if (typeof run === 'function') run(...args);
		};
		id = later(next, Math.max(4, stretched(ms)));
		chains.set(id, id);
		return id;
	};
	root.clearInterval = root.clearTimeout = (id) => {
		cancel(chains.get(id) ?? id);
		chains.delete(id);
	};

	const frame = root.requestAnimationFrame.bind(root);
	root.requestAnimationFrame = (draw) => frame((ms) => draw(elapsed(ms)));
	const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp').get;
	Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { return elapsed(stamp.call(this)); } });

	const Offline = root.OfflineAudioContext;
	const timeOf = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime').get;
	const { resume, suspend, startRendering } = Offline.prototype;
	const RATE = 48000;
	/** The frames of a step: 10.7 ms, four quanta. */
	const STEP = 512;
	/** Longer than any page lives, in seconds. It is memory of the page: 0.4 MB a second. */
	const LONGEST = 1200;

	/**
	 * The page's AudioContext, made of an offline one that is rendered a step at a time, as far as the clock is. A real one
	 * can only be slowed by suspending it, and each suspend throws away what its output had buffered (1% of the song, measured).
	 */
	class AudioContext extends Offline {
		#wanted = true;
		#parked;
		#from = 0;
		#began = slowed(wall());
		#frames = 0;
		#behind = 0;

		constructor() {
			super(2, LONGEST * RATE, RATE);
			contexts.push(this);
			// The page is not told of the steps.
			this.addEventListener('statechange', (event) => event.stopImmediatePropagation());
			this.#step();
			startRendering.call(this).catch((error) => console.warn('[slow]', error));
		}
		/** Where the sound should be, in seconds: the clock, one step ahead of what is rendered at most. */
		#target() {
			return this.#wanted ? this.#from + (slowed(wall()) - this.#began) / 1000 : this.#from;
		}
		#step() {
			this.#frames += STEP;
			const at = this.#frames / RATE;
			suspend.call(this, at).then(() => this.#next(at)).catch((error) => console.warn('[slow]', error));
		}
		#next(at) {
			if (!this.#wanted) {
				this.#parked = () => this.#next(at);
				return;
			}
			const early = at - this.#target();
			if (early > 0) return void later(() => this.#next(at), Math.max(1, early * 1000 * (wall() >= moment() ? factor : 1)));
			this.#behind = Math.max(this.#behind, -early);
			this.#step();
			void resume.call(this);
		}
		get currentTime() {
			// Never before what is rendered: a note scheduled there would start late.
			return Math.max(this.#target(), timeOf.call(this));
		}
		get state() {
			return this.#wanted ? 'running' : 'suspended';
		}
		get baseLatency() {
			return 0.01;
		}
		get outputLatency() {
			return 0;
		}
		resume() {
			if (!this.#wanted) {
				this.#began = slowed(wall());
				this.#wanted = true;
				const parked = this.#parked;
				this.#parked = undefined;
				parked?.();
			}
			return Promise.resolve();
		}
		suspend() {
			this.#from = this.currentTime;
			this.#wanted = false;
			return Promise.resolve();
		}
		close() {
			return this.suspend();
		}
		report() {
			return { slow: at !== Infinity, behind: this.#behind, at: timeOf.call(this) };
		}
	}
	const moment = () => at;
	root.AudioContext = AudioContext;
	root.webkitAudioContext = AudioContext;
	// The page asks this to know that it renders a file: ours is no such context.
	Object.defineProperty(Offline, Symbol.hasInstance, { value: (c) => Offline.prototype.isPrototypeOf(c) && !AudioContext.prototype.isPrototypeOf(c) });
})();
