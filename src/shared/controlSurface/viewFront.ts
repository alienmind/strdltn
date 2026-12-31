// Which view the encoders of a control surface follow, as on Ableton's Push: the controls of a device while the Devices
// are in front, the levels of the parts while the Faders are.

export type SurfaceView = 'devices' | 'faders';

export class ViewFront {
	private readonly seen: Record<SurfaceView, boolean> = { devices: false, faders: false };
	private last: SurfaceView = 'faders';

	/** The view in sight; of two, the one shown or touched last. With neither in sight it stays what it was. */
	get now(): SurfaceView {
		return this.last;
	}

	sight(view: SurfaceView, visible: boolean): void {
		const came = visible && !this.seen[view];
		this.seen[view] = visible;
		const other = view === 'devices' ? 'faders' : 'devices';
		if (came) this.last = view;
		else if (!visible && this.seen[other]) this.last = other;
	}

	/** A hand is in the view. */
	touched(view: SurfaceView): void {
		this.last = view;
	}
}
