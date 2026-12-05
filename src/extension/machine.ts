// The settings of this machine that Music Controls shows, not of a song: MIDI map mode (every Rack knob and fader), and
// how a clip is recorded (overdub, the input it takes). Each view that has a part of them reads them here, so there is
// one of each, not one per view or per editor. Overdub and the input are kept between runs.
import * as vscode from 'vscode';
import { type ControlsState, type MachineControl, recordInputOf } from '../shared/controls';
import { Setting, Switch } from '../shared/switch';

const OVERDUB_KEY = 'strdltn.recordOverdub';
const INPUT_KEY = 'strdltn.recordInput';

type MachineState = Pick<ControlsState, 'midiMap' | 'overdub' | 'recordInput' | 'recordInputs' | 'armed'>;

/** The part armed for recording: its song, its index in `readChains`, and how far the take is. */
export interface ArmedPart {
	uri: string;
	chain: number;
	phase: 'waiting' | 'countIn' | 'recording';
}

export class MachineControls {
	readonly mapMode = new Switch(false);
	readonly overdub: Switch;
	/** The input recordings take now: the chosen one, or all while the chosen port is not plugged in (`recordInputOf`). */
	readonly recordInput: Setting<string>;
	private chosenInput: string;
	private inputs: string[] = [];
	private readonly armed = new Setting<string | undefined>(undefined);
	private armedNow?: ArmedPart;
	private readonly listeners: Array<() => void> = [];

	/** `onMapEnd`: map mode went off, so a MIDI learn still waiting for a knob must end without mapping. */
	constructor(
		private readonly memento: vscode.Memento,
		onMapEnd: () => void,
	) {
		this.mapMode.onChange((on) => on || onMapEnd());
		this.overdub = new Switch(memento.get<boolean>(OVERDUB_KEY, false), (on) => void memento.update(OVERDUB_KEY, on));
		this.chosenInput = memento.get<string>(INPUT_KEY, 'all');
		this.recordInput = new Setting(recordInputOf(this.chosenInput, this.inputs));
		for (const setting of [this.mapMode, this.overdub, this.recordInput, this.armed] as Setting<unknown>[]) setting.onChange(() => this.changed());
	}

	/** Music Controls changes one: MAPPINGS and its right-click run the MIDI mappings commands (src/extension/mappings.ts). */
	control(message: MachineControl): void {
		switch (message.type) {
			case 'midiMap':
				return this.mapMode.set(message.on);
			case 'overdub':
				return this.overdub.set(message.on);
			case 'recordInput':
				this.chosenInput = message.input;
				void this.memento.update(INPUT_KEY, message.input);
				return this.recordInput.set(recordInputOf(message.input, this.inputs));
			case 'midiMapMenu':
				if (message.action === 'clear') return void vscode.commands.executeCommand('strdltn.mappings.clear');
				void vscode.commands.executeCommand('strdltn.mappings.show');
				return;
		}
	}

	/** The MIDI inputs of the machine, for the input menu. */
	setInputs(inputs: string[]): void {
		if (inputs.join('\n') === this.inputs.join('\n')) return;
		this.inputs = inputs;
		this.recordInput.set(recordInputOf(this.chosenInput, inputs));
		this.changed();
	}

	/** The clip armed for recording now, with its phase, or none. The listeners hear of it when the label changes. */
	setArmed(label: string | undefined, part?: ArmedPart): void {
		this.armedNow = part;
		this.armed.set(label);
	}

	/** The part armed now, for the A buttons of the Racks and the Faders view. */
	armedPart(): ArmedPart | undefined {
		return this.armed.value ? this.armedNow : undefined;
	}

	onChange(listener: () => void): void {
		this.listeners.push(listener);
	}

	state(): MachineState {
		return {
			midiMap: this.mapMode.on,
			overdub: this.overdub.on,
			recordInput: this.recordInput.value,
			recordInputs: this.inputs,
			...(this.armed.value ? { armed: this.armed.value } : {}),
		};
	}

	private changed(): void {
		for (const listener of this.listeners) listener();
	}
}
