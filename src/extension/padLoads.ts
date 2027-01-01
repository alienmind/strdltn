// The notice while the samples of drum pads are on their way (src/shared/padLoading.ts). It takes no focus, counts up, says
// ready and goes. The sounds that did not come are named in a warning.
import { notices, type Task } from '#host';
import type { PadLoad } from '../shared/padLoading';

/** How long "ready" stays. */
const READY_MS = 1200;
/** A page that is closed while it loads sends no end. */
const LOST_MS = 30_000;

interface Open {
	task?: Task;
	last: PadLoad;
	close(): void;
	lost: ReturnType<typeof setTimeout>;
}

export class PadLoads {
	private readonly open = new Map<string, Open>();
	/** The notice that says ready, by what was loaded. */
	private readonly ready = new Map<string, () => void>();

	heard(load: PadLoad): void {
		const over = load.done >= load.total;
		const open = this.open.get(load.id) ?? (over ? undefined : this.show(load));
		if (open) {
			open.last = load;
			open.task?.report(over && !load.failed.length ? 'ready' : progress(load));
		}
		if (!over) return;
		this.open.delete(load.id);
		if (open) {
			clearTimeout(open.lost);
			this.end(load, open.close);
		}
		if (load.failed.length) void notices.warn(`strdltn: ${[...new Set(load.failed)].join(', ')} could not be loaded. Check the network, then play again.`);
	}

	/** Two views ask for the sounds of one machine: while the other load goes on, or already says ready, this one goes without a word. */
	private end({ what, failed }: PadLoad, close: () => void): void {
		if (failed.length || this.ready.has(what) || [...this.open.values()].some(({ last }) => last.what === what)) return close();
		this.ready.set(what, close);
		setTimeout(() => {
			this.ready.delete(what);
			close();
		}, READY_MS);
	}

	private show(load: PadLoad): Open {
		let close = () => {};
		const closed = new Promise<void>((resolve) => (close = resolve));
		const lost = setTimeout(() => {
			this.open.delete(load.id);
			close();
		}, LOST_MS);
		const open: Open = { last: load, close, lost };
		this.open.set(load.id, open);
		void notices.during({ title: `strdltn: loading ${load.what}` }, (task) => {
			open.task = task;
			task.report(progress(open.last));
			return closed;
		});
		return open;
	}
}

const progress = ({ done, total }: PadLoad): string => (total > 1 ? `${done} of ${total}` : '...');
