import { settings } from '#host';
import { frameRateOf } from '../shared/drawFrame';
import { LATENCY_SETTING, latencyOf } from '../shared/latency';
import type { EditorSettings } from '../shared/protocol';

/**
 * The settings `strdltn.editor.*` for the Strudel editor. An empty font and a size of 0 mean: as the VS Code editor.
 * `silent`: the song sounds in the engine page (src/extension/enginePage.ts), not in the webview.
 */
export function editorSettings(silent = false): EditorSettings {
	return {
		theme: settings.get('strdltn.editor.theme', 'strudelTheme'),
		fontFamily: settings.get('strdltn.editor.fontFamily', '') || settings.get('editor.fontFamily', 'monospace'),
		fontSize: settings.get('strdltn.editor.fontSize', 0) || settings.get('editor.fontSize', 14),
		autocomplete: settings.get('strdltn.editor.autocomplete', true),
		frameRate: frameRateOf(settings.get('strdltn.visuals.frameRate', 60)),
		visualsInEditor: settings.get<boolean>('strdltn.visuals.inEditor', false),
		latency: latencyOf(settings.get(LATENCY_SETTING)),
		samplePrefetch: settings.get<boolean>('strdltn.experimental.samplePrefetch', false),
		...(silent ? { silent: true } : {}),
	};
}

/** "Visuals in editor" on, in the user's settings as the switch of the Browser view writes it: it holds in every window. */
export async function turnOnVisuals(): Promise<void> {
	await settings.set('strdltn.visuals.inEditor', true);
}
