// The settings `strdltn.editor.*` in the Strudel editor: theme, font, and upstream's completion.
import * as strudelCodemirror from '@strudel/codemirror';
import type { EditorSettings } from '../shared/protocol';
import { AudioOutput } from './audioOutput';

import { sound } from './sound';

export { sound };

/** The page's AudioContext. The first settings make it, before anything else of the page asks for one. */
export const output = new AudioOutput();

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
export function applyEditorSettings(settings: EditorSettings, mirror: SettingsTarget | undefined, log: (level: 'info', message: string) => void, visuals?: { setFrameRate(fps: number): void; setWanted(wanted: boolean): void }): void {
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
	output.open(settings.latency);
	visuals?.setFrameRate(settings.frameRate);
	visuals?.setWanted(settings.visualsInEditor !== false);
	sound.here = !settings.silent;
	log('info', `settings: theme=${theme} font=${fontFamily} size=${fontSize} completion=${autocomplete} fps=${settings.frameRate} visuals=${settings.visualsInEditor !== false} latency=${output.label()}`);
}
