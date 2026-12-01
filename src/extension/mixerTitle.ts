// The actions of the Faders view's title bar: Expand all or Collapse all strips, write the parts' colors, the MIDI
// mappings, and remove every knob mapping. They live in VS Code's title bar of the view (or of its tab when floated), not
// in a row of the page, so every view offers its actions in one place and with VS Code's own icons. The page reports
// which apply after each draw (`title` in src/shared/mixer.ts); context keys show and hide the buttons.
import * as vscode from 'vscode';
import type { FromMixer, ToMixer } from '../shared/mixer';

type TitleState = Extract<FromMixer, { type: 'title' }>;

/** The last state set, so a draw that changes nothing sets no context key. */
let last = '';

/** Shows the title bar actions that apply. Called with each `title` message of the page. */
export function setMixerTitle(state: TitleState): void {
	const keys: Record<string, boolean> = {
		'strdltn.mixer.canFold': state.canFold,
		'strdltn.mixer.allOpen': state.allOpen,
		'strdltn.mixer.canSaveColors': state.canSaveColors,
		'strdltn.mixer.hasKnobs': state.hasKnobs,
	};
	const now = JSON.stringify(keys);
	if (now === last) return;
	last = now;
	for (const [key, value] of Object.entries(keys)) void vscode.commands.executeCommand('setContext', key, value);
}

/** What the commands need of the Faders view: a message to its page, and one as if its page had sent it. */
export interface MixerTitleTarget {
	post(message: ToMixer): void;
	receive(message: FromMixer): void;
}

export function registerMixerTitle(mixer: MixerTitleTarget): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand('strdltn.mixer.expandAll', () => mixer.post({ type: 'title', action: 'expand' })),
		vscode.commands.registerCommand('strdltn.mixer.collapseAll', () => mixer.post({ type: 'title', action: 'collapse' })),
		vscode.commands.registerCommand('strdltn.mixer.mappings', () => mixer.post({ type: 'title', action: 'mappings' })),
		vscode.commands.registerCommand('strdltn.mixer.saveColors', () => mixer.receive({ type: 'assignColors' })),
		vscode.commands.registerCommand('strdltn.mixer.resetMidi', () => mixer.receive({ type: 'unmapKnobs' })),
	];
}
