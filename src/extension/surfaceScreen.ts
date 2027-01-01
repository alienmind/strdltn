// What the screen of a connected Push shows: our logo when it comes, then the devices or the levels its encoders turn.
// The picture is drawn and sent by a thread, on the web by the page (src/shared/controlSurface/screen/).
import { desktop } from '#desktop';
import { type Disposable, home, type Log, type Thread, threads } from '#host';
import type { FromDisplay, ToDisplay } from '../shared/controlSurface/screen/messages';
import type { ScreenView } from '../shared/controlSurface/screen/view';
import { USB, USB_BINARY_ENV } from '../shared/nativeBinaries';

const LOOK_MS = 50;
/** The logo stays this long, or until a hand touches the device. */
export const LOGO_MS = 4000;

export class SurfaceScreen implements Disposable {
	private thread?: Thread;
	private timer?: ReturnType<typeof setInterval>;
	private logoUntil = 0;
	private shown = '';

	constructor(
		private readonly view: () => ScreenView,
		private readonly output: Log,
	) {}

	/** A Push came or went. */
	follow(on: boolean): void {
		if (on === !!this.thread) return;
		if (!on) return this.end();
		const binary = desktop?.bundledBinary(home.tool.at('dist').disk, USB, this.output);
		if (desktop && !binary) return;
		this.thread = threads.start('display-worker', binary ? { variables: { [USB_BINARY_ENV]: binary } } : {});
		this.thread.onMessage((message) => this.heard(message as FromDisplay));
		this.thread.onFail((error) => this.output.line(`Push screen: ${error.message}`));
		this.logoUntil = Date.now() + LOGO_MS;
		this.timer = setInterval(() => this.look(), LOOK_MS);
		this.look();
	}

	private heard(message: FromDisplay): void {
		if (message.type === 'failed') return this.output.line(`Push screen: ${message.reason}`);
		this.output.line('Push screen: connected');
		// On the web the user allows it later than the pads: the logo counts from then.
		this.logoUntil = Date.now() + LOGO_MS;
		this.shown = '';
		this.look();
	}

	touched(): void {
		this.logoUntil = 0;
	}

	private look(): void {
		const view: ScreenView = Date.now() < this.logoUntil ? { kind: 'logo' } : this.view();
		const text = JSON.stringify(view);
		if (text === this.shown) return;
		this.shown = text;
		this.post({ type: 'show', view });
	}

	private post(message: ToDisplay): void {
		this.thread?.post(message);
	}

	private end(): void {
		clearInterval(this.timer);
		this.post({ type: 'close' });
		void this.thread?.end();
		this.thread = undefined;
		this.shown = '';
	}

	dispose(): void {
		if (this.thread) this.end();
	}
}
