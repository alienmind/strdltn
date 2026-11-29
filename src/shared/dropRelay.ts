// The drop relay of Browser drags. A drag from the Browser webview never reaches another
// webview or the text editor: Chromium gives the drag events of a page only to pages of the
// same renderer process, and every webview has its own (measured on VS Code 1.147 with a
// real mouse, 2026-11-29). What does arrive, about 1 ms after the button is let go, is a
// `pointerover` in the page under the pointer. So the Browser says when its drag ends and
// whether that was outside itself, the targets say when the pointer comes in from outside
// their page with no button held, and the two together within RELAY_MS are the drop.

/**
 * How close the end of a drag and the pointer coming into a target must be. Measured gap:
 * about 1 ms; the messages of two pages reach the host in their own time, so it is wider.
 * Kept short so a drag let go elsewhere, then a move into the editor, is not taken for a drop.
 */
export const RELAY_MS = 300;

export class DropRelay {
	/** When the drag in progress started; undefined when no drag is on. */
	private startedAt?: number;
	/** When the drag ended outside the Browser, waiting for a target; 0 when not waiting. */
	private endedAt = 0;
	/** A target the pointer came into before the drag's end reached us. */
	private pending?: { at: number; drop: () => void };

	// Node runs the unit tests with type stripping, which does not take parameter properties.
	private readonly now: () => number;

	constructor(now: () => number = () => Date.now()) {
		this.now = now;
	}

	/** A Browser drag started. */
	start(): void {
		this.startedAt = this.now();
		this.endedAt = 0;
		this.pending = undefined;
	}

	/**
	 * The Browser drag ended. `outside`: let go outside the Browser's page. A drag let go inside
	 * the Browser, or not started, drops nothing. Returns whether a drop ran.
	 */
	end(outside: boolean): boolean {
		const pending = this.pending;
		this.pending = undefined;
		const startedAt = this.startedAt;
		if (!outside || startedAt === undefined) {
			this.cancel();
			return false;
		}
		// No pointer event reaches a target during a drag, so a target the pointer came into
		// after the drag started, and only just before its end arrived here, is the drop.
		if (pending && this.now() - pending.at < RELAY_MS && pending.at >= startedAt) {
			this.cancel();
			pending.drop();
			return true;
		}
		this.endedAt = this.now();
		return false;
	}

	/**
	 * The pointer came into a target from outside its page, with no button held (a drag that
	 * Escape cancelled over the target comes in with the button still down, and is ignored by
	 * the target before it gets here). `drop` does the drop there. Returns whether it ran.
	 */
	enter(drop: () => void): boolean {
		if (this.startedAt === undefined) return false;
		if (this.endedAt && this.now() - this.endedAt < RELAY_MS) {
			this.cancel();
			drop();
			return true;
		}
		if (!this.endedAt) this.pending = { at: this.now(), drop };
		else this.cancel();
		return false;
	}

	/** No drag is on any more. */
	cancel(): void {
		this.startedAt = undefined;
		this.endedAt = 0;
		this.pending = undefined;
	}
}
