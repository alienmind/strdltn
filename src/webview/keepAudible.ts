// A hidden page whose output is silent is throttled by Chromium: its timers run once a second and its process drops to
// the priority class Idle, so the scheduler loses notes after a silent passage. Chromium calls a page silent below
// about -72 dBFS. Measured in a hidden webview view of VS Code 1.149 (spike S4, doc/ARCHITECTURE.md "Engine"): a 10 Hz
// sine at -66 dBFS kept 20 timer ticks a second and no dropped slot, at -80 dBFS the page fell to 1 tick a second.
// 10 Hz at that level is far under hearing and under what a speaker plays. It goes straight to the destination, past
// the meters, the limiter and the recorder's tap, and runs only while the song plays.

const FREQUENCY = 10;
/** -66 dBFS. */
const LEVEL = 0.0005;

export class KeepAudible {
	/** On in the engine of the shared engine experiment, whose page is hidden most of the time. */
	enabled = false;
	private tone: { oscillator: OscillatorNode; gain: GainNode } | undefined;

	constructor(private readonly context: () => AudioContext) {}

	playing(on: boolean): void {
		if (on && this.enabled && !this.tone) this.start();
		if (!on && this.tone) this.stop();
	}

	private start(): void {
		const context = this.context();
		const oscillator = context.createOscillator();
		oscillator.frequency.value = FREQUENCY;
		const gain = context.createGain();
		gain.gain.value = LEVEL;
		oscillator.connect(gain).connect(context.destination);
		oscillator.start();
		this.tone = { oscillator, gain };
	}

	private stop(): void {
		const tone = this.tone;
		this.tone = undefined;
		tone?.oscillator.stop();
		tone?.gain.disconnect();
	}
}
