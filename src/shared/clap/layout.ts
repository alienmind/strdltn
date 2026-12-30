// The offsets of CLAP 1.2.7's structs on wasm32 that the host (clapHost.ts) reads and writes.

export const LAYOUT = {
	entry: { init: 12, getFactory: 20 },
	factory: { count: 0, descriptor: 4, create: 8 },
	descriptor: { id: 12, name: 16, vendor: 20, version: 36, features: 44 },
	plugin: { init: 8, destroy: 12, activate: 16, deactivate: 20, start: 24, stop: 28, reset: 32, process: 36, extension: 40, onMainThread: 44 },
	host: { size: 48, name: 16, vendor: 20, url: 24, version: 28, extension: 32, restart: 36, process: 40, callback: 44 },
	process: { size: 40, steady: 0, frames: 8, transport: 12, inputs: 16, outputs: 20, inputCount: 24, outputCount: 28, inEvents: 32, outEvents: 36 },
	audio: { size: 24, data32: 0, channels: 8 },
	paramEvent: { size: 48, type: 5, id: 16, note: 24, port: 28, channel: 30, key: 32, value: 40 },
	transport: { size: 104, type: 9, flags: 16, beats: 24, seconds: 32, tempo: 40 },
	param: { size: 1320, id: 0, flags: 4, name: 12, min: 1296, max: 1304, initial: 1312 },
	webview: { uri: 0, resource: 4, receive: 8 },
	state: { save: 0, load: 4 },
	params: { count: 0, info: 4, value: 8, flush: 20 },
} as const;
