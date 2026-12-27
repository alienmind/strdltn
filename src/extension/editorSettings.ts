import * as vscode from 'vscode';
import { frameRateOf } from '../shared/drawFrame';
import { LATENCY_SETTING, latencyOf } from '../shared/latency';
import type { EditorSettings } from '../shared/protocol';

/**
 * The settings `strdltn.editor.*` for the Strudel editor. An empty font and a size of 0 mean: as the VS Code editor.
 * `silent`: the song sounds in the engine page (src/extension/enginePage.ts), not in the webview.
 */
export function editorSettings(silent = false): EditorSettings {
	const ours = vscode.workspace.getConfiguration('strdltn.editor');
	const editor = vscode.workspace.getConfiguration('editor');
	return {
		theme: ours.get('theme', 'strudelTheme'),
		fontFamily: ours.get('fontFamily', '') || editor.get('fontFamily', 'monospace'),
		fontSize: ours.get('fontSize', 0) || editor.get('fontSize', 14),
		autocomplete: ours.get('autocomplete', true),
		frameRate: frameRateOf(vscode.workspace.getConfiguration('strdltn.visuals').get('frameRate', 60)),
		visualsInEditor: vscode.workspace.getConfiguration('strdltn.visuals').get<boolean>('inEditor', false),
		latency: latencyOf(vscode.workspace.getConfiguration().get(LATENCY_SETTING)),
		samplePrefetch: vscode.workspace.getConfiguration('strdltn.experimental').get<boolean>('samplePrefetch', false),
		...(silent ? { silent: true } : {}),
	};
}

/** "Visuals in editor" on, in the user's settings as the switch of the Browser view writes it: it holds in every window. */
export async function turnOnVisuals(): Promise<void> {
	await vscode.workspace.getConfiguration('strdltn.visuals').update('inEditor', true, vscode.ConfigurationTarget.Global);
}
