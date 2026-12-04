import * as vscode from 'vscode';
import { frameRateOf } from '../shared/drawFrame';
import type { EditorSettings } from '../shared/protocol';
import { engineUrl } from '../shared/remoteEngine';

/** The settings `strdltn.editor.*` for the Strudel editor. An empty font and a size of 0 mean: as the VS Code editor. */
export function editorSettings(): EditorSettings {
	const ours = vscode.workspace.getConfiguration('strdltn.editor');
	const editor = vscode.workspace.getConfiguration('editor');
	return {
		theme: ours.get('theme', 'strudelTheme'),
		fontFamily: ours.get('fontFamily', '') || editor.get('fontFamily', 'monospace'),
		fontSize: ours.get('fontSize', 0) || editor.get('fontSize', 14),
		autocomplete: ours.get('autocomplete', true),
		frameRate: frameRateOf(vscode.workspace.getConfiguration('strdltn.visuals').get('frameRate', 60)),
		...(engineUrl(process.env) ? { silent: true } : {}),
	};
}
