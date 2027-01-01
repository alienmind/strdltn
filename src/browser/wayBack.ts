// The places of the Browser as steps of the page's Back, for a phone: from Drums it goes to All before it leaves the
// Browser. The steps are those of the Browser's own history (src/shared/history.ts).
import { layerOpened } from '../ui/layer';

export class WayBack {
	private readonly gone: (() => void)[] = [];
	/** The place the Browser started at: what is before it was not gone to on this visit. */
	private start: number | undefined;

	/** `back`: one place back in the Browser. */
	constructor(
		private readonly root: HTMLElement,
		private readonly back: () => void,
	) {}

	/** The Browser is `depth` places into its history. */
	at(depth: number): void {
		this.start = Math.min(this.start ?? depth, depth);
		// Out of sight the app itself took it to another place, such as that of a new track: nobody went there.
		if (!this.root.offsetWidth) this.start = Math.max(this.start, depth - this.gone.length);
		while (this.gone.length > depth - this.start) this.gone.pop()?.();
		while (this.gone.length < depth - this.start) this.gone.push(layerOpened(() => this.undo(), { over: 'browser' }));
	}

	private undo(): boolean {
		this.gone.pop()?.();
		if (this.root.offsetWidth > 0) {
			this.back();
			return true;
		}
		this.start = (this.start ?? 0) + 1;
		return false;
	}
}
