// The firmwares of a song's engine, VIBE FM (`vibefm1`, src/webview/vibe/) and emulated FM-1 (`fm1`, src/webview/fm1/),
// set up the same way in the song's webview and in the engine page (src/engine/). Both modules keep one set of copies per
// page, so each page sets them up once with its own way to the host.
import type { DeviceInfo } from '../shared/devices';
import type { FirmwareInfo } from '../shared/protocol';
import { initFm1, previewFm1, pruneFm1, registerFm1Firmware, stopFm1Preview, stopFm1Transport } from './fm1';
import type { PreviewFirmware } from './songPreview';
import { addFirmware, deviceRequest, initFirmware, previewFirmware, registerFirmware, setFirmwareCache, stopFirmwarePreview, transport } from './vibe';

export { addFirmware, deviceRequest, pruneFm1, setFirmwareCache };

export interface SongFirmwareHost {
	log(level: 'info' | 'warn' | 'error', message: string): void;
	/** The scheduler's cycle now, and whether the song plays. For a firmware's own transport. */
	clock(): { cycle: number; cps: number; playing: boolean };
	/** The copies that run, for the Devices view. */
	devices(list: DeviceInfo[]): void;
	/** A screen frame of a copy a panel shows. */
	frame(key: string, px: Uint8Array, values: number[]): void;
	/** The input of the meter of the part a note comes from. */
	meter(value: unknown): AudioNode | undefined;
	/** The files a firmware stored in an earlier session. */
	storeFiles(id: string): Promise<Record<string, Uint8Array>>;
	/** A firmware wrote a stored file, or deleted it (`data` null). */
	store(id: string, name: string, data: Uint8Array | null): void;
	/** The address of fm1-emu's `fm1_web.wasm`, which the host downloads on demand. */
	emuWasmUrl(): Promise<string | undefined>;
}

export function initSongFirmware(host: SongFirmwareHost): void {
	const { log, clock, devices, frame, meter, storeFiles, store, emuWasmUrl } = host;
	initFirmware({ log, clock, devices, frame, meter, storeFiles, store });
	initFm1({ log, emuWasmUrl, meter, cps: () => clock().cps });
}

/** The firmwares of the song's firmware folder, both kinds. */
export function setFirmwareList(list: FirmwareInfo[]): void {
	registerFirmware(list);
	registerFm1Firmware(list);
}

/** The song started or stopped: the firmwares' sequencers follow. */
export function firmwareTransport(started: boolean): void {
	transport(started);
	if (!started) stopFm1Transport();
}

/** Stop: the previews and the FM-1's transport. */
export function stopFirmwares(): void {
	stopFirmwarePreview();
	stopFm1Preview();
	stopFm1Transport();
}

/** A preview of a firmware sound from the Browser. */
export const previewFirmwares: PreviewFirmware = {
	vibe: previewFirmware,
	fm1: previewFm1,
	stop: (kind) => {
		if (kind !== 'fm1') stopFirmwarePreview();
		if (kind !== 'vibe') stopFm1Preview();
	},
};
