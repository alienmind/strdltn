// The host side of the Browser view's switches that are settings (src/shared/viewToggles.ts): it writes the setting a
// switch asks for, and tells the view whenever one of them changes, from the view or from the Settings UI.
import * as vscode from 'vscode';
import type { ToBrowser } from '../shared/browser';
import { readToggles, toggleSetting, VIEW_TOGGLES } from '../shared/viewToggles';

export class ViewTogglesHost implements vscode.Disposable {
	private readonly listener: vscode.Disposable;

	constructor(private readonly post: (message: ToBrowser) => void) {
		this.listener = vscode.workspace.onDidChangeConfiguration((event) => {
			if (VIEW_TOGGLES.some((toggle) => event.affectsConfiguration(`strdltn.${toggle.setting}`))) this.send();
		});
	}

	send(): void {
		const config = vscode.workspace.getConfiguration('strdltn');
		this.post({ type: 'toggles', values: readToggles((setting) => config.get(setting)) });
	}

	/** User settings, as the Settings UI writes them by default: the switch holds in every window and after a reload. */
	async set(setting: unknown, on: unknown): Promise<void> {
		const key = toggleSetting(setting);
		if (key && typeof on === 'boolean') await vscode.workspace.getConfiguration('strdltn').update(key, on, vscode.ConfigurationTarget.Global);
	}

	dispose(): void {
		this.listener.dispose();
	}
}
