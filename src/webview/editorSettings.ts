// The settings `strdltn.editor.*` in the Strudel editor: theme, font, and upstream's completion.
import * as strudelCodemirror from '@strudel/codemirror';
import type { EditorSettings } from '../shared/protocol';

/** Off when the song sounds in the engine page of the standalone app (`silent`): notes then go nowhere. */
export const sound = { here: true };

/** The few methods of upstream's StrudelMirror that take a setting. */
interface SettingsTarget {
	setTheme(theme: string): void;
	setFontSize(size: number): void;
	setFontFamily(family: string): void;
	setAutocompletionEnabled(enabled: boolean): void;
}

/**
 * Upstream keeps the settings in a store that the editor reads when it is created, so the store is set first and a new
 * editor starts with them. An editor that exists is told as well. `isAutoCompletionEnabled` is upstream's completion of
 * function names, with their reference beside the list, and chord symbols.
 */
export function applyEditorSettings(settings: EditorSettings, mirror: SettingsTarget | undefined, log: (level: 'info', message: string) => void, visuals?: { setFrameRate(fps: number): void }): void {
	const theme = settings.theme in strudelCodemirror.themes ? settings.theme : 'strudelTheme';
	const { fontFamily, fontSize, autocomplete } = settings;
	try {
		strudelCodemirror.codemirrorSettings.set({ ...strudelCodemirror.codemirrorSettings.get(), theme, fontFamily, fontSize, isAutoCompletionEnabled: autocomplete });
	} catch {
		// The store writes to localStorage. Without it the editor is told below.
	}
	if (mirror) {
		mirror.setTheme(theme);
		mirror.setFontSize(fontSize);
		mirror.setFontFamily(fontFamily);
		mirror.setAutocompletionEnabled(autocomplete);
	}
	visuals?.setFrameRate(settings.frameRate);
	sound.here = !settings.silent;
	log('info', `settings: theme=${theme} font=${fontFamily} size=${fontSize} completion=${autocomplete} fps=${settings.frameRate}`);
}
