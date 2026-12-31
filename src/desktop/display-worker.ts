// The thread that draws and sends the screen of a Push on the desktop, bundled as dist/display-worker.cjs. The web has the
// page for it (src/web/pushDisplay.ts). The JavaScript of `usb` (node-usb) is in the bundle; its binary is in dist/native/
// and comes from the path the host puts in this thread's environment (scripts/build.mjs).
import { findByIds, WebUSBDevice } from 'usb';
import { parentPort } from 'node:worker_threads';
import type { FromDisplay, ToDisplay } from '../shared/controlSurface/screen/messages';
import { type DisplayDevice, PUSH_DISPLAYS, PushScreen } from '../shared/controlSurface/screen/sender';
import type { ScreenView } from '../shared/controlSurface/screen/view';

/** While Ableton Live has the screen, it is asked for again this often. */
const AGAIN_MS = 5000;

const port = parentPort!;
const say = (message: FromDisplay) => port.postMessage(message);

class Display {
	private screen?: PushScreen;
	private view?: ScreenView;
	private opening = false;
	private timer?: ReturnType<typeof setTimeout>;
	private said = '';

	show(view: ScreenView): void {
		const first = !this.view;
		this.view = view;
		if (this.screen) this.screen.show(view);
		else if (first) void this.open();
	}

	private async open(): Promise<void> {
		if (this.opening || this.screen || !this.view) return;
		this.opening = true;
		try {
			this.screen = await PushScreen.open(await pushDisplay(), (error) => this.lost(error)).catch((error: Error) => {
				throw new Error(`${error.message} (does Ableton Live have it?)`);
			});
			this.said = '';
			say({ type: 'open' });
			if (this.view) this.screen.show(this.view);
			else await this.close();
		} catch (error) {
			this.lost(error as Error);
		} finally {
			this.opening = false;
		}
	}

	private lost(error: Error): void {
		this.screen = undefined;
		if (error.message !== this.said) say({ type: 'failed', reason: error.message });
		this.said = error.message;
		clearTimeout(this.timer);
		if (this.view) this.timer = setTimeout(() => void this.open(), AGAIN_MS);
	}

	async close(): Promise<void> {
		clearTimeout(this.timer);
		const { screen } = this;
		this.view = undefined;
		this.screen = undefined;
		await screen?.close();
	}
}

/** The display of the Push on USB, behind the calls of WebUSB. */
async function pushDisplay(): Promise<DisplayDevice> {
	for (const { vendorId, productId } of PUSH_DISPLAYS) {
		const found = findByIds(vendorId, productId);
		if (!found) continue;
		const device = await WebUSBDevice.createInstance(found);
		return {
			get configuration() {
				return device.configuration;
			},
			open: () => device.open(),
			close: () => device.close(),
			selectConfiguration: (value) => device.selectConfiguration(value),
			claimInterface: (index) => device.claimInterface(index),
			// It takes the whole buffer behind a view.
			transferOut: (endpoint, data) => device.transferOut(endpoint, data.slice().buffer),
		};
	}
	throw new Error('no display of a Push on USB');
}

const display = new Display();
port.on('message', (message: ToDisplay) => {
	if (message.type === 'show') display.show(message.view);
	else void display.close();
});
