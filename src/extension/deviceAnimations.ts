// What moves by itself in the Devices view (the line of the song, the live spectrum and wave, the lights of the pads) on or
// off: the setting `strdltn.devices.animations`, view state that is never in the song. The two buttons in the view's title
// bar and the Settings editor change the same value.
import * as vscode from 'vscode';
import { Switch } from '../shared/switch';

const SECTION = 'strdltn';
const KEY = 'devices.animations';

const read = (): boolean => vscode.workspace.getConfiguration(SECTION).get(KEY) !== false;

export function registerDeviceAnimations(): { on: Switch; disposables: vscode.Disposable[] } {
	const on = new Switch(read(), (value) => void vscode.workspace.getConfiguration(SECTION).update(KEY, value, vscode.ConfigurationTarget.Global));
	return {
		on,
		disposables: [
			vscode.commands.registerCommand('strdltn.devices.animate', () => on.set(true)),
			vscode.commands.registerCommand('strdltn.devices.still', () => on.set(false)),
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (event.affectsConfiguration(`${SECTION}.${KEY}`)) on.set(read());
			}),
		],
	};
}
