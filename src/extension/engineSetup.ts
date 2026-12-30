// Where the songs sound (`strdltn.experimental.engineHost`): the engine page and what follows a change of it. A change stops every
// song, because a song's webview keeps its scheduler on another clock when it is silent (src/webview/main.ts, getTime),
// and tells every webview whether it is silent now.
import * as vscode from 'vscode';
import { editorSettings } from './editorSettings';
import { ENGINE_HOST_SETTING, EnginePage } from './enginePage';
import type { Parts } from './parts';
import type { Session } from './session';
import { RemoteEngine } from './remoteEngine';
import { SHOW_CODE_SETTING } from '../shared/stageCode';
import { StageCodeHost } from './stageCode';

/** fm1-emu's wasm, or undefined with the reason in the output: an `fm1` part is then silent. */
function emuWasm(p: Parts): Promise<vscode.Uri | undefined> {
	return p.market.emuWasmFile().catch((error: unknown) => {
		p.output.appendLine(`engine page: fm1-emu not available: ${(error as Error)?.message ?? String(error)}`);
		return undefined;
	});
}

/**
 * The song of the engine page lost its view: another view of it plays it on (its silent webview evaluates and takes the
 * page over from its cycle). Another tab of the song, or VS Code's text editor of it, whose stage the play makes.
 */
function resumeElsewhere(p: Parts, document: vscode.TextDocument, gone: Session): boolean {
	const next = [...p.sessions.all].find((session) => session !== gone && session.document === document && session.ready);
	if (next) {
		next.play();
		return true;
	}
	if (!vscode.window.visibleTextEditors.some((editor) => editor.document === document)) return false;
	p.sessions.play(document);
	return true;
}

export function setupEngine(p: Parts): vscode.Disposable[] {
	const page = new EnginePage({ context: p.context, output: p.output, packs: p.packs, firmwareCache: p.firmwareCache, firmwareStore: p.firmwareStore, emuWasm: () => emuWasm(p) });
	// The key on the stage writes the user setting, as the Browser's chip does.
	const showCode = (on: boolean) => void vscode.workspace.getConfiguration('strdltn').update(SHOW_CODE_SETTING, on, vscode.ConfigurationTarget.Global);
	p.remoteEngine = new RemoteEngine(page, p.output, { midi: () => p.midi, limiterOn: () => p.limiter.on, plugins: (session) => p.plugins.messageFor(session), showCode, resume: (document, gone) => resumeElsewhere(p, document, gone) });
	p.stageCode = new StageCodeHost({
		front: () => p.mixer?.front(),
		playing: () => p.remoteEngine.playing,
		error: (document) => [...p.sessions.all].find((session) => session.document === document && session.error)?.error,
		connected: () => page.browser && page.connected,
		send: (view) => page.sendCode(view),
	});
	return [
		page,
		p.remoteEngine,
		p.stageCode,
		page.onConnected(() => p.stageCode.resend()),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration(ENGINE_HOST_SETTING)) page.settingChanged(true);
		}),
		page.onDidChangeHost((host) => {
			p.transport.stopAll(...p.sessions.all);
			for (const session of p.sessions.all) if (session.ready) session.post({ type: 'settings', settings: editorSettings(host === 'browser') });
			for (const session of p.sessions.all) p.plugins.ready(session);
		}),
	];
}
