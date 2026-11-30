// Messages of the Devices view: between the engine (the webview that plays a song), the extension host, and the
// Devices view in the bottom panel. A firmware runs in the engine's AudioWorklet; the view is another webview, so
// everything goes through the host. See "Devices" in doc/ARCHITECTURE.md.

/** A parameter a firmware declared with vibe_params (vibe_wasm_param_info). */
export interface DeviceParam {
	index: number;
	id: string;
	name: string;
	min: number;
	max: number;
	def: number;
	unit: string;
	/** 0 for a continuous value, else the number of steps. */
	steps: number;
}

/** One running copy of a firmware: one per firmware and orbit. */
export interface DeviceInfo {
	/** `<id>@<orbit>`, unique in its engine. */
	key: string;
	id: string;
	orbit: number;
	params: DeviceParam[];
	/** MIDI messages that reached this copy from `.midi("vibefm1:<id>")`, counted since it started. */
	midiIn?: number;
}

/** What the view asks of a device. Routed to the engine that runs it. */
export type DeviceRequest =
	/** A panel opened or closed: the firmware draws only while one is open. */
	| { action: 'draw'; key: string; on: boolean }
	/** The view painted the last frame: the next may come (one frame in flight per panel, spike F1). */
	| { action: 'painted'; key: string }
	| { action: 'param'; key: string; index: number; value: number }
	/** A VIBE_EV_BUTTON (3) or VIBE_EV_ENCODER (4) event, ids as in vibe.h. */
	| { action: 'control'; key: string; event: 3 | 4; id: number; down: number; value: number };

/** A device as the view sees it: with the song that plays it. */
export interface ViewDevice extends DeviceInfo {
	/** Which engine runs it: an id the host gives each one. */
	engine: string;
	song: string;
	/** Track color (`#rrggbb`) of the owning chain in the song, when matched. */
	color?: string;
	/** Owning chain name in the song, when matched. */
	chainName?: string;
}

export type ToDevices =
	| { type: 'devices'; devices: ViewDevice[] }
	/**
	 * What this page is. `only`: a tab with one device taken out of the view (`<engine>/<key>`). `out`: in the view, the
	 * devices that are in a tab now.
	 */
	| { type: 'page'; only?: string; out: string[] }
	/** A display frame: 480 x 320 RGB565, row by row, and the parameters' values now. */
	| { type: 'frame'; engine: string; key: string; px: Uint8Array; values: number[] };

export type FromDevices =
	| { type: 'ready' }
	| ({ type: 'request'; engine: string } & DeviceRequest)
	/** Take a device out of the view into an editor tab. */
	| { type: 'takeOut'; engine: string; key: string }
	/** Copies a `.vp(id, val)` snippet to the clipboard from a knob context menu. */
	| { type: 'copyText'; text: string }
	/** Inserts a `.vp(id, slider(...))` snippet into the active editor from a knob context menu. */
	| { type: 'insertText'; text: string }
	/**
	 * "Insert slider" on a knob: `const <NAME> = slider(...)` above the part that plays the device, and
	 * `.vp("<id>", <NAME>)` on it, in one undo step.
	 */
	| { type: 'insertSlider'; engine: string; key: string; index: number; value: number }
	| { type: 'state'; panels: { key: string; open: boolean; frames: number; where: string; color?: string }[] }
	| { type: 'log'; message: string };
