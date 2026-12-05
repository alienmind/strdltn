// The cables of the Faders shown or hidden: the setting `strdltn.faders.cables` (view state, never in the song) as a
// Switch the Faders page follows. The eye in the view's title bar and the Settings editor change the same value.
import * as vscode from 'vscode';
import { cablesOn } from '../shared/fadersView';
import { Switch } from '../shared/switch';

const SECTION = 'strdltn';
const KEY = 'faders.cables';

const read = (): boolean => cablesOn(vscode.workspace.getConfiguration(SECTION).get(KEY));

export function cablesSwitch(): Switch {
	return new Switch(read(), (on) => void vscode.workspace.getConfiguration(SECTION).update(KEY, on, vscode.ConfigurationTarget.Global));
}

/** The two buttons of the title bar, and a change made in Settings. */
export function registerFadersCables(cables: Switch): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand('strdltn.faders.showCables', () => cables.set(true)),
		vscode.commands.registerCommand('strdltn.faders.hideCables', () => cables.set(false)),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration(`${SECTION}.${KEY}`)) cables.set(read());
		}),
	];
}
