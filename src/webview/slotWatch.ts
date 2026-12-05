/** The part of upstream's Cyclist a slot watcher reads. */
export interface SlotScheduler {
	lastTick: number;
	latency?: number;
	pattern: unknown;
	clock?: { duration?: number };
}

type SlotListener = (phase: number) => void;

interface Watch {
	listeners: Set<SlotListener>;
	lastSeen: number;
	pattern: unknown;
}

const watches = new WeakMap<object, Watch>();

/**
 * Calls `listener` with the phase of every slot upstream's Cyclist queries, until the returned function is called.
 *
 * Cyclist reads `pattern` once per slot that it queries, right after it sets `lastTick` to the slot's phase, and
 * skips the read for a slot that is already late. An accessor on the instance therefore sees every queried slot
 * without a change to the scheduler. One accessor serves every listener (the stutter probe and the audio probe may
 * watch at once), and the plain property comes back when the last listener goes.
 */
export function watchSlots(scheduler: SlotScheduler, listener: SlotListener): () => void {
	let watch = watches.get(scheduler);
	if (!watch) watch = install(scheduler);
	watch.listeners.add(listener);
	return () => {
		watch.listeners.delete(listener);
		if (watch.listeners.size) return;
		watches.delete(scheduler);
		Object.defineProperty(scheduler, 'pattern', { configurable: true, enumerable: true, writable: true, value: watch.pattern });
	};
}

function install(scheduler: SlotScheduler): Watch {
	const watch: Watch = { listeners: new Set(), lastSeen: -1, pattern: scheduler.pattern };
	watches.set(scheduler, watch);
	Object.defineProperty(scheduler, 'pattern', {
		configurable: true,
		get: () => {
			const phase = scheduler.lastTick;
			// setPattern and other readers outside a slot read `pattern` too: the same phase is not a new slot.
			if (phase !== watch.lastSeen) {
				watch.lastSeen = phase;
				for (const listener of watch.listeners) listener(phase);
			}
			return watch.pattern;
		},
		set: (value: unknown) => {
			watch.pattern = value;
		},
	});
	return watch;
}
