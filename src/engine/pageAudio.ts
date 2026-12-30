// What the engine page sends about its sound and runs beside superdough: the firmwares (`vibefm1`, `fm1`) and the
// meters and spectrum of the parts, with the song's webview's own modules (src/webview/songFirmware.ts,
// songMeters.ts). Their frames go up the channel and reach the views as the webview's would.
import { readByteRecord } from '../shared/bytesJson';
import { type DeviceInfo, devicesOf } from '../shared/devices';
import type { EngineSounds, PageQuestion } from '../shared/engineControl';
import type { FromPage, ToPage } from '../shared/engineRelay';
import { addFirmware, deviceRequest, firmwareTransport, initSongFirmware, pruneFm1, setFirmwareCache, setFirmwareList, stopFirmwares } from '../webview/songFirmware';
import { SongMeters } from '../webview/songMeters';

export interface PageAudioDeps {
	/** The scheduler's cycle and tempo, and whether it runs. */
	clock(): { cycle: number; cps: number; playing: boolean };
	post(message: FromPage): void;
	frame(key: string, px: Uint8Array, values: number[]): void;
	ask(question: PageQuestion): Promise<unknown>;
	warn(message: string): void;
	/** `?meters=` of the page's address: ms between the Faders' frames (`METER_MS` when not given), 0 for none. */
	meterMs?: number;
}

/**
 * The Faders' frames from the page: 10 a second, not the webview's 20. Measured on 2 E-cores: at
 * 20 a second the page dropped 37-95 slots in 64 bars, at 10 a second 18 and 18, with no meters 1 and 7. The page's
 * main thread runs the scheduler at Normal priority, and each frame reads every part's analysers and sends a POST.
 */
const METER_MS = 100;

const field = (answer: unknown, name: string): unknown => (answer && typeof answer === 'object' ? (answer as Record<string, unknown>)[name] : undefined);

export class PageAudio {
	readonly meters: SongMeters;
	/** `firmware(...)` of a song: VIBE FM firmwares from an address. */
	readonly firmwareScope = addFirmware;
	/** The firmwares that run, as last sent: a song that takes the page over gets them again on its play. */
	private devices: DeviceInfo[] = [];
	/** The code that plays: the devices of a song before it are not listed. */
	private code = '';

	private readonly post: (message: FromPage) => void;

	constructor(deps: PageAudioDeps) {
		this.post = deps.post;
		this.meters = new SongMeters({
			playing: () => deps.clock().playing,
			scopes: (scopes) => deps.post({ type: 'scopes', scopes }),
			spectrum: (chain, frame) => deps.post({ type: 'spectrum', chain, ...frame }),
			hits: (chain, hits) => deps.post({ type: 'hits', chain, hits }),
			// The page's clock and limiter have their own timers (clockReport.ts, songControls.ts).
			tick: () => undefined,
			here: () => true,
			frameMs: deps.meterMs ?? METER_MS,
		});
		initSongFirmware({
			log: (level, message) => (level === 'info' ? console.info(message) : deps.warn(message)),
			clock: deps.clock,
			devices: (devices) => {
				this.devices = devices;
				this.postDevices();
			},
			frame: deps.frame,
			meter: (value) => this.meters.input(value),
			storeFiles: async (firmware) => readByteRecord(field(await deps.ask({ type: 'firmwareStore', firmware }), 'files')),
			store: (firmware, name, data) => deps.post({ type: 'firmwareStore', firmware, name, data }),
			emuWasmUrl: async () => {
				const url = field(await deps.ask({ type: 'emuWasm' }), 'url');
				return typeof url === 'string' ? url : undefined;
			},
		});
	}

	/** The firmwares of the song's folder and the cached copies of those it loads from an address. */
	setSounds(sounds: EngineSounds): void {
		setFirmwareList(sounds.firmware);
		setFirmwareCache(sounds.firmwareCache);
	}

	/** A message about the sound: a firmware's knob, screen or program, or which streams a view reads. */
	handle(message: Extract<ToPage, { type: 'device' | 'meters' | 'spectrum' }>): boolean {
		if (message.type === 'device') deviceRequest(message.request);
		else if (message.type === 'meters') this.meters.wantMeters(message.on, message.parts);
		else this.meters.wantSpectrum(message.chains ?? []);
		return true;
	}

	evaluated(code: string): void {
		pruneFm1(code);
		this.code = code;
		if (this.devices.length) this.postDevices();
	}

	toggled(started: boolean): void {
		firmwareTransport(started);
		this.meters.update();
		// The list goes to the song that plays: after another song took the page over, its Devices view has it at once.
		if (started) this.postDevices();
	}

	private postDevices(): void {
		this.post({ type: 'devices', devices: devicesOf(this.code, this.devices) });
	}

	stop(): void {
		stopFirmwares();
	}
}
