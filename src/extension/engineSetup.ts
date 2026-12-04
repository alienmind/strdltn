// Where the songs sound (`strdltn.experimental.engineHost`): the engine page and what follows a change of it. A change stops every
// song, because a song's webview keeps its scheduler on another clock when it is silent (src/webview/main.ts, getTime),
// and tells every webview whether it is silent now.
import * as vscode from 'vscode';
import { editorSettings } from './editorSettings';
import { ENGINE_HOST_SETTING, EnginePage } from './enginePage';
import type { Parts } from './parts';
import { RemoteEngine } from './remoteEngine';

export function setupEngine(p: Parts): vscode.Disposable[] {
	const page = new EnginePage({ context: p.context, output: p.output, packs: p.packs, firmwareCache: p.firmwareCache });
	p.remoteEngine = new RemoteEngine(page, p.output, { midi: () => p.midi, limiterOn: () => p.limiter.on });
	return [
		page,
		p.remoteEngine,
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration(ENGINE_HOST_SETTING)) page.settingChanged();
		}),
		page.onDidChangeHost((host) => {
			p.transport.stopAll(...p.sessions.all);
			for (const session of p.sessions.all) if (session.ready) session.post({ type: 'settings', settings: editorSettings(host === 'browser') });
		}),
	];
}
