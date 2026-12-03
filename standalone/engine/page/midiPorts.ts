// WebMIDI the way upstream does it: @strudel/midi's `.midi()` and `midin()` open the ports through WebMidi.js in this
// page, which works in a top-level page (a VS Code webview may not use MIDI). The page turns it on at boot so that
// the port lists can be reported; a song's first `.midi()` then finds it on.
import { enableWebMidi, WebMidi } from '@strudel/midi';
import type { MidiPorts } from '../../../src/shared/engineControl';

interface Port {
	name: string;
}

export class Midi {
	private enabled = false;
	private error: string | undefined;

	constructor(private readonly changed: () => void) {}

	async enable(): Promise<void> {
		if (typeof navigator.requestMIDIAccess !== 'function') {
			this.error = 'this browser has no WebMIDI';
			return;
		}
		try {
			await enableWebMidi({ onConnected: this.changed, onDisconnected: this.changed });
			this.enabled = true;
		} catch (error) {
			this.error = String((error as Error)?.message ?? error);
		}
		this.changed();
	}

	ports(): MidiPorts {
		const names = (ports: Port[] | undefined) => (ports ?? []).map((port) => port.name);
		return {
			enabled: this.enabled,
			...(this.error ? { error: this.error } : {}),
			inputs: this.enabled ? names(WebMidi.inputs) : [],
			outputs: this.enabled ? names(WebMidi.outputs) : [],
		};
	}
}
