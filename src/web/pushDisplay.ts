// The screen of a Push for the host's code, which runs in a worker: the page has it by WebUSB. The browser asks the user
// which device a page may use, and only after a click; one that was allowed before opens by itself.
import type { FromDisplay, ToDisplay } from '../shared/controlSurface/screen/messages';
import { type DisplayDevice, PUSH_DISPLAYS, PushScreen } from '../shared/controlSurface/screen/sender';
import type { ScreenView } from '../shared/controlSurface/screen/view';
import type { Host } from './host';

/** The part of WebUSB used here; TypeScript's DOM types have none of it. */
interface Usb {
	getDevices(): Promise<(DisplayDevice & { vendorId: number; productId: number })[]>;
	requestDevice(options: { filters: typeof PUSH_DISPLAYS }): Promise<DisplayDevice>;
}

const usb = (): Usb | undefined => (navigator as Navigator & { usb?: Usb }).usb;

export class PushDisplay {
	private screen?: PushScreen;
	private view?: ScreenView;
	private opening = false;

	constructor(
		private readonly host: Host,
		/** Whether the user is to be offered the screen: a Push is there and its screen is not allowed yet. */
		private readonly offer: (on: boolean) => void,
	) {
		host.on('display', ({ message }) => this.receive(message));
	}

	private receive(message: ToDisplay): void {
		if (message.type === 'close') return this.close();
		const first = !this.view;
		this.view = message.view;
		if (this.screen) this.screen.show(message.view);
		else if (first) void this.openAllowed();
	}

	private async openAllowed(): Promise<void> {
		const known = await usb()?.getDevices();
		const device = known?.find((one) => PUSH_DISPLAYS.some((p) => p.vendorId === one.vendorId && p.productId === one.productId));
		if (device) return this.open(device);
		this.offer(!!usb());
	}

	/** After a click: the browser shows its list of devices. */
	async ask(): Promise<void> {
		// It fails when the user closes the list; the offer stays then.
		const device = await usb()?.requestDevice({ filters: PUSH_DISPLAYS }).catch(() => undefined);
		if (device) await this.open(device);
	}

	private async open(device: DisplayDevice): Promise<void> {
		if (this.opening || this.screen) return;
		this.opening = true;
		try {
			this.screen = await PushScreen.open(device, (error) => this.lost(error));
			this.offer(false);
			this.say({ type: 'open' });
			if (this.view) this.screen.show(this.view);
			else this.close();
		} catch (error) {
			this.offer(true);
			this.say({ type: 'failed', reason: `${(error as Error).message} (does Ableton Live have it?)` });
		} finally {
			this.opening = false;
		}
	}

	private lost(error: Error): void {
		this.screen = undefined;
		this.offer(!!this.view);
		this.say({ type: 'failed', reason: error.message });
	}

	private close(): void {
		void this.screen?.close();
		this.screen = undefined;
		this.view = undefined;
		this.offer(false);
	}

	private say(message: FromDisplay): void {
		this.host.post({ type: 'display', message });
	}
}
