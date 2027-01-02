// Sends pictures to the display of a Push 2 or a Push 3 over USB. The device is behind the few calls of WebUSB it needs,
// so the same code runs on a page and on whatever gives those calls elsewhere. The numbers are from Ableton's "Push 2 MIDI
// and Display Interface Manual"; a Push 3 has a product number of its own.
import { FRAME_HEADER, ScreenPainter } from './draw.ts';
import type { ScreenView } from './view.ts';

export const PUSH_DISPLAYS = [
	{ vendorId: 0x2982, productId: 0x1967 },
	{ vendorId: 0x2982, productId: 0x1969 },
];
const INTERFACE = 0;
const ENDPOINT = 1;
/** The display goes black when it gets nothing for 2 seconds. */
const AGAIN_MS = 1000;

/** What a sender asks of a USB device: a part of WebUSB's `USBDevice`. */
export interface DisplayDevice {
	readonly configuration: unknown;
	open(): Promise<void>;
	close(): Promise<void>;
	selectConfiguration(value: number): Promise<void>;
	claimInterface(index: number): Promise<void>;
	transferOut(endpoint: number, data: Uint8Array): Promise<{ status?: string }>;
}

export class PushScreen {
	private readonly device: DisplayDevice;
	private readonly failed: (error: Error) => void;
	private readonly painter = new ScreenPainter();
	private picture?: Uint8Array;
	private timer?: ReturnType<typeof setTimeout>;
	private sending = false;
	/** A newer picture came while one was on its way. */
	private again = false;
	private closed = false;

	private constructor(device: DisplayDevice, failed: (error: Error) => void) {
		this.device = device;
		this.failed = failed;
	}

	/** Fails when another program has the display: Live, while it runs. */
	static async open(device: DisplayDevice, failed: (error: Error) => void): Promise<PushScreen> {
		await device.open();
		if (!device.configuration) await device.selectConfiguration(1);
		await device.claimInterface(INTERFACE);
		return new PushScreen(device, failed);
	}

	show(view: ScreenView): void {
		this.picture = this.painter.frame(view);
		void this.send();
	}

	private async send(): Promise<void> {
		if (this.closed || !this.picture) return;
		if (this.sending) return void (this.again = true);
		this.sending = true;
		clearTimeout(this.timer);
		try {
			do {
				this.again = false;
				await this.device.transferOut(ENDPOINT, FRAME_HEADER);
				await this.device.transferOut(ENDPOINT, this.picture);
			} while (this.again && !this.closed);
		} catch (error) {
			if (!this.closed) {
				this.closed = true;
				this.failed(error as Error);
			}
			return;
		} finally {
			this.sending = false;
		}
		this.timer = setTimeout(() => void this.send(), AGAIN_MS);
	}

	async close(): Promise<void> {
		this.closed = true;
		clearTimeout(this.timer);
		// Unplugged, it is closed already.
		await this.device.close().catch(() => undefined);
	}
}
