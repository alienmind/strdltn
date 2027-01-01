// The place of a take with no editor open (src/extension/clips.ts).
import type { ToClip } from '../shared/clipView';
import type { ClipSurface } from './clipTab';

/**
 * Where a part armed by its A button records with no editor open: it draws nothing, and the end of the take (the
 * `record` view going off) closes it. An editor opened on the part meanwhile takes its place.
 */
export class ArmSurface implements ClipSurface {
	readonly visible = false;
	private closed?: () => void;

	post(message: ToClip): void {
		if (message.type === 'record' && message.view.phase === 'off') this.close();
	}

	reveal(): void {}

	onMessage(): void {}

	onClose(listener: () => void): void {
		this.closed = listener;
	}

	close(): void {
		const closed = this.closed;
		this.closed = undefined;
		closed?.();
	}
}
