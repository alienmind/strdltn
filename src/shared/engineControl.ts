// The control messages of the standalone engine page (standalone/engine/): what its server sends down the event
// stream, and the state the page reports back.

export type EngineCommand =
	| { type: 'play'; id: number; code: string }
	| { type: 'stop'; id: number }
	| { type: 'state'; id: number }
	| { type: 'measure'; id: number; bars: number };

/** A command from the event stream, checked. Undefined for anything that is not one. */
export function readCommand(value: unknown): EngineCommand | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const { type, id, code, bars } = value as Record<string, unknown>;
	if (typeof id !== 'number' || !Number.isInteger(id)) return undefined;
	switch (type) {
		case 'play':
			return typeof code === 'string' ? { type, id, code } : undefined;
		case 'stop':
		case 'state':
			return { type, id };
		case 'measure':
			return typeof bars === 'number' && Number.isInteger(bars) && bars > 0 ? { type, id, bars } : undefined;
		default:
			return undefined;
	}
}

export interface MidiPorts {
	/** WebMIDI is on: `navigator.requestMIDIAccess()` resolved. */
	enabled: boolean;
	error?: string;
	inputs: string[];
	outputs: string[];
}

export interface EngineAudio {
	state: string;
	sampleRate: number;
	baseLatency: number | null;
	outputLatency: number | null;
}

export interface EngineState {
	/** The default sounds are loaded (or their wait ran out): a play starts at once. */
	booted: boolean;
	started: boolean;
	/** The cycle the scheduler is at; 0 before the first play. */
	cycle: number;
	cps: number;
	/** The error of the last evaluation, if it failed. */
	error?: string;
	evaluations: number;
	/** The AudioContext did not start without a click: the page shows its overlay. */
	needsClick: boolean;
	visuals: boolean;
	/** The stage's frame rate now, and how often underruns of the sound made it lower it. */
	stage?: { fps: number; lowered: number };
	audio: EngineAudio;
	midi: MidiPorts;
	/** Files the page fetched that answered with an error status (samples, packs). */
	failedFiles: { url: string; status: number }[];
	/** Warnings and errors from upstream's logger and ours, the last ones. */
	warnings: string[];
}

/** Adds `line` to `lines`, keeping the last `max`. */
export function keepLast(lines: string[], line: string, max: number): void {
	lines.push(line);
	if (lines.length > max) lines.splice(0, lines.length - max);
}
