// The clip editor's place in the Devices view: one at a time, drawn over the Racks as Live draws its clip view in the
// same bottom area as the devices. The clip host (clips.ts) talks to it as to any `ClipSurface`; the view's page mounts
// the editor (src/clip/editor.ts) when it is opened and drops it when it is closed.
import type { ClipSurface } from './clips';
import type { FromClip } from '../shared/clipView';
import type { FromDevices, ToDevices } from '../shared/devices';

interface Open {
	title: string;
	message: ((message: FromClip) => void)[];
	close: (() => void)[];
}

export class ClipSlot {
	private current?: Open;

	constructor(
		private readonly post: (message: ToDevices) => void,
		private readonly visible: () => boolean,
		private readonly reveal: () => void,
	) {}

	/** Opens the editor of a part in the view, closing the one that was open. */
	open(title: string): ClipSurface {
		this.closeCurrent(true);
		const open: Open = { title, message: [], close: [] };
		this.current = open;
		this.post({ type: 'clipOpen', title });
		this.reveal();
		const isOpen = () => this.current === open;
		const visible = () => isOpen() && this.visible();
		return {
			post: (message) => {
				if (isOpen()) this.post({ type: 'clip', message });
			},
			reveal: () => {
				if (isOpen()) this.reveal();
			},
			get visible() {
				return visible();
			},
			onMessage: (listener) => open.message.push(listener),
			onClose: (listener) => open.close.push(listener),
			close: () => {
				if (isOpen()) this.closeCurrent(true);
			},
		};
	}

	/** A message of the view's page about the editor. True when it was one. */
	fromPage(message: FromDevices): boolean {
		if (message.type === 'clip') {
			for (const listener of this.current?.message ?? []) listener(message.message);
			return true;
		}
		if (message.type === 'clipClosed') {
			this.closeCurrent(false);
			return true;
		}
		return false;
	}

	/** The view's page came (again): it gets the open editor back, which then asks for its model. */
	pageReady(): void {
		if (this.current) this.post({ type: 'clipOpen', title: this.current.title });
	}

	private closeCurrent(tellPage: boolean): void {
		const open = this.current;
		if (!open) return;
		this.current = undefined;
		if (tellPage) this.post({ type: 'clipClose' });
		for (const listener of open.close) listener();
	}
}
