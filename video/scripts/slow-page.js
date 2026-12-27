// Slows every clock of a page or of a Node process, for a take in slow motion (slow.mjs). Run as text before the page's
// own scripts, so a library that keeps `performance.now` or `requestAnimationFrame` for itself keeps these. Until
// `__slow.set(at, factor)` the clocks run as always; from the moment `at` (the wall clock, in ms) a second lasts `factor`.
// Every process gets the same `at`, so the times they send each other still agree.
//
// Sound: an AudioContext cannot run slower, but it can stand still. While slow it is suspended and resumed so it keeps to
// the slowed clock. No sample is lost over a suspend, so what the page records is the sound at its normal speed.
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
			for (const c of contexts) c.begin();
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

	const base = BaseAudioContext.prototype;
	const timeOf = Object.getOwnPropertyDescriptor(base, 'currentTime').get;
	const stateOf = Object.getOwnPropertyDescriptor(base, 'state').get;
	const { resume, suspend } = AudioContext.prototype;
	// How far behind the slowed clock the sound is kept, in seconds: it runs from LATEST to SOONEST. Never ahead: a
	// note scheduled for a moment that has passed starts late, and a suspend takes a while to come through.
	const LATEST = -0.06;
	const SOONEST = -0.035;

	class Pace {
		constructor(context) {
			this.context = context;
			this.wanted = true;
			this.slow = false;
			this.switches = 0;
			this.ahead = -Infinity;
			this.behind = Infinity;
			// First of all listeners: the page is not told of the suspends made here.
			context.addEventListener('statechange', (event) => { if (this.slow) event.stopImmediatePropagation(); });
			if (at !== Infinity) this.begin();
		}
		/** Where the sound should be on the slowed clock. */
		target() {
			return this.from + (slowed(wall()) - this.began) / 1000;
		}
		begin() {
			if (this.slow) return;
			// Not started yet: it is paced from its first sound on.
			if (stateOf.call(this.context) !== 'running' || wall() < at) return void later(() => this.begin(), 5);
			this.slow = true;
			this.from = timeOf.call(this.context) - SOONEST;
			this.began = slowed(wall());
			this.running = true;
			this.step();
		}
		step() {
			const off = timeOf.call(this.context) - this.target();
			this.ahead = Math.max(this.ahead, off);
			this.behind = Math.min(this.behind, off);
			if (this.wanted) {
				const run = this.running ? off < SOONEST : off < LATEST;
				if (run !== this.running) {
					this.running = run;
					this.switches++;
					(run ? resume : suspend).call(this.context).catch((error) => console.warn('[slow]', error));
				}
			}
			later(() => this.step(), 4);
		}
		report() {
			return { slow: this.slow, switches: this.switches, ahead: this.ahead, behind: this.behind, at: timeOf.call(this.context) };
		}
	}
	const paces = new WeakMap();
	root.AudioContext = class AudioContext extends root.AudioContext {
		constructor(...args) {
			super(...args);
			const pace = new Pace(this);
			paces.set(this, pace);
			contexts.push(pace);
		}
		resume() {
			const pace = paces.get(this);
			if (!pace?.slow) return resume.call(this);
			pace.wanted = true;
			return Promise.resolve();
		}
	};
	Object.defineProperty(base, 'currentTime', { configurable: true, get() { const p = paces.get(this); return p?.slow ? p.target() : timeOf.call(this); } });
	Object.defineProperty(base, 'state', { configurable: true, get() { return paces.get(this)?.slow ? 'running' : stateOf.call(this); } });
})();
